// Package media implements the two-phase upload flow for review photos and
// private verification evidence.
//
// Security model:
//   - Clients never upload through the API; they receive a presigned POST
//     policy (server-chosen key, exact content type, size range, 5-minute
//     expiry) and upload directly to object storage.
//   - EVERYTHING stages into the PRIVATE bucket. Nothing a user uploaded is
//     ever publicly readable as-is.
//   - Finalizing PUBLIC review media validates the file signature, decodes,
//     and re-encodes the image — which strips all EXIF/GPS metadata — then
//     writes the clean copy to the public bucket and deletes the staging
//     object.
//   - Finalizing PRIVATE evidence validates the signature only (originals are
//     preserved for verification integrity) and never leaves the private
//     bucket; access is via short-lived presigned GETs for the owner and
//     moderators only.
package media

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"io"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kudosay-platform/backend/internal/platform/database"
	"github.com/kudosay-platform/backend/internal/platform/storage"
	"github.com/kudosay-platform/backend/internal/platform/web"
	"github.com/kudosay-platform/backend/internal/reviews"
)

const (
	MinUploadBytes       = 1 << 10  // 1 KiB
	MaxUploadBytes       = 10 << 20 // 10 MiB
	PresignTTL           = 5 * time.Minute
	FinalizeWindow       = 2 * PresignTTL
	MaxMediaPerReview    = 5
	MaxEvidencePerReview = 5
	// Decompression-bomb guard. A decoded image costs up to 4 bytes a pixel,
	// so 24 MP is about 96 MB; the app uploads 1600 px, far below it.
	maxPixels = 24_000_000
	// Images decoded at once. Each can take ~100 MB at maxPixels, and the
	// instance has 512 MB: more callers wait their turn instead.
	decodeConcurrency = 2

	// Re-encode qualities. Thumbnails go lower: they are shown small, and
	// bytes are a household cost on the target networks.
	fullJPEGQuality  = 85
	thumbJPEGQuality = 80
)

// Content types accepted for upload. Public media must decode as JPEG/PNG at
// finalize (WebP is accepted for private evidence, where no re-encode occurs).
var publicContentTypes = map[string]string{
	"image/jpeg": "jpg",
	"image/png":  "png",
}

var evidenceContentTypes = map[string]string{
	"image/jpeg": "jpg",
	"image/png":  "png",
	"image/webp": "webp",
}

// EvidenceKinds mirror the schema constraint.
var EvidenceKinds = map[string]bool{
	"receipt": true, "order_screenshot": true, "product_photo": true,
	"service_result": true, "location_qr": true,
}

// Service coordinates DB rows and object storage.
type Service struct {
	pool          *pgxpool.Pool
	store         storage.Store
	reviewsRepo   *reviews.Repo
	privateBucket string
	publicBucket  string
	decodeSlots   chan struct{}
}

func NewService(pool *pgxpool.Pool, store storage.Store, reviewsRepo *reviews.Repo, privateBucket, publicBucket string) *Service {
	return &Service{pool: pool, store: store, reviewsRepo: reviewsRepo,
		privateBucket: privateBucket, publicBucket: publicBucket,
		decodeSlots: make(chan struct{}, decodeConcurrency)}
}

// acquireDecode waits for a decode slot, or gives up when the request does.
// The returned func releases the slot.
func (s *Service) acquireDecode(ctx context.Context) (func(), error) {
	select {
	case s.decodeSlots <- struct{}{}:
		return func() { <-s.decodeSlots }, nil
	case <-ctx.Done():
		return nil, &web.Error{Status: 503, Code: "server_busy",
			Message: "too many photos are being processed; try again shortly", Internal: ctx.Err()}
	}
}

// dimensionsOK bounds an image before it is decoded.
func dimensionsOK(cfg image.Config) bool {
	return cfg.Width > 0 && cfg.Height > 0 && int64(cfg.Width)*int64(cfg.Height) <= maxPixels
}

var errStorageDisabled = &web.Error{Status: 503, Code: "storage_unavailable",
	Message: "media uploads are not available: object storage is not configured"}

// requireOwnReview loads the review and enforces authorship.
func (s *Service) requireOwnReview(ctx context.Context, reviewID, userID uuid.UUID) error {
	var authorID uuid.UUID
	var status string
	err := s.pool.QueryRow(ctx, `
		SELECT user_id, moderation_status FROM reviews WHERE id = $1`, reviewID).Scan(&authorID, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return web.ErrNotFound("review")
	}
	if err != nil {
		return fmt.Errorf("loading review: %w", err)
	}
	if authorID != userID {
		return web.ErrForbidden("you can only attach files to your own review")
	}
	if status == reviews.StatusRemoved || status == reviews.StatusRejected {
		return web.ErrConflict("this review can no longer be modified")
	}
	return nil
}

type stagedObject struct {
	id    uuid.UUID
	key   string
	table string
}

// cleanupStaleUploads removes expired staged objects before they can consume
// a review's upload allowance indefinitely. Database rows are deleted only
// after object removal succeeds so cleanup can be retried safely.
func (s *Service) cleanupStaleUploads(ctx context.Context, reviewID uuid.UUID) error {
	cutoff := time.Now().UTC().Add(-FinalizeWindow)
	rows, err := s.pool.Query(ctx, `
		SELECT id, object_key, 'review_media' FROM review_media
		WHERE review_id = $1
		  AND ((status = 'staged' AND created_at < $2)
		       OR (status = 'processing' AND processing_started_at < $2))
		UNION ALL
		SELECT id, object_key, 'review_evidence' FROM review_evidence
		WHERE review_id = $1 AND status = 'staged' AND created_at < $2
		UNION ALL
		SELECT id, staging_key, 'review_media_staging' FROM review_media
		WHERE review_id = $1 AND status = 'ready' AND staging_key IS NOT NULL`, reviewID, cutoff)
	if err != nil {
		return fmt.Errorf("querying stale uploads: %w", err)
	}
	var stale []stagedObject
	for rows.Next() {
		var item stagedObject
		if err := rows.Scan(&item.id, &item.key, &item.table); err != nil {
			rows.Close()
			return fmt.Errorf("scanning stale upload: %w", err)
		}
		stale = append(stale, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("iterating stale uploads: %w", err)
	}
	rows.Close()

	for _, item := range stale {
		if err := s.store.Remove(ctx, s.privateBucket, item.key); err != nil {
			if item.table == "review_media_staging" {
				slog.WarnContext(ctx, "failed to retry finalized staging cleanup",
					"upload_id", item.id, "object_key", item.key, "error", err)
				continue
			}
			return fmt.Errorf("removing stale upload object: %w", err)
		}
		var affected int64
		switch item.table {
		case "review_media":
			tag, execErr := s.pool.Exec(ctx, `
				DELETE FROM review_media
				WHERE id = $1
				  AND ((status = 'staged' AND created_at < $2)
				       OR (status = 'processing' AND processing_started_at < $2))`, item.id, cutoff)
			err = execErr
			affected = tag.RowsAffected()
		case "review_evidence":
			tag, execErr := s.pool.Exec(ctx, `
				DELETE FROM review_evidence
				WHERE id = $1 AND status = 'staged' AND created_at < $2`, item.id, cutoff)
			err = execErr
			affected = tag.RowsAffected()
		case "review_media_staging":
			tag, execErr := s.pool.Exec(ctx, `
				UPDATE review_media SET staging_key = NULL
				WHERE id = $1 AND status = 'ready' AND staging_key = $2`, item.id, item.key)
			err = execErr
			affected = tag.RowsAffected()
		default:
			slog.ErrorContext(ctx, "unexpected stale upload table", "table", item.table)
			continue
		}
		if err != nil {
			return fmt.Errorf("deleting stale upload row: %w", err)
		}
		if affected == 0 {
			slog.InfoContext(ctx, "stale upload changed during cleanup", "upload_id", item.id)
		}
	}
	return nil
}

// UploadTicket is returned by presign operations.
type UploadTicket struct {
	UploadID uuid.UUID             `json:"upload_id"`
	Upload   storage.PresignedPost `json:"upload"`
}

// PresignReviewMedia stages a public review photo upload.
func (s *Service) PresignReviewMedia(ctx context.Context, reviewID, userID uuid.UUID, contentType string) (UploadTicket, error) {
	if s.store == nil {
		return UploadTicket{}, errStorageDisabled
	}
	if _, ok := publicContentTypes[contentType]; !ok {
		return UploadTicket{}, web.ErrValidation("invalid upload").
			WithDetail("content_type", "must be image/jpeg or image/png")
	}
	if err := s.requireOwnReview(ctx, reviewID, userID); err != nil {
		return UploadTicket{}, err
	}
	if err := s.cleanupStaleUploads(ctx, reviewID); err != nil {
		return UploadTicket{}, err
	}
	var count int
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*) FROM review_media WHERE review_id = $1 AND status <> 'removed'`, reviewID).Scan(&count); err != nil {
		return UploadTicket{}, fmt.Errorf("counting media: %w", err)
	}
	if count >= MaxMediaPerReview {
		return UploadTicket{}, web.ErrConflict(fmt.Sprintf("at most %d photos per review", MaxMediaPerReview))
	}

	id := uuid.New()
	stagingKey := fmt.Sprintf("staging/media/%s/%s.%s", userID, id, publicContentTypes[contentType])
	post, err := s.store.PresignUpload(ctx, s.privateBucket, stagingKey, contentType, MinUploadBytes, MaxUploadBytes, PresignTTL)
	if err != nil {
		return UploadTicket{}, fmt.Errorf("presigning media upload: %w", err)
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO review_media (id, review_id, object_key, staging_key, content_type, status)
		VALUES ($1, $2, $3, $3, $4, 'staged')`, id, reviewID, stagingKey, contentType); err != nil {
		return UploadTicket{}, fmt.Errorf("recording staged media: %w", err)
	}
	return UploadTicket{UploadID: id, Upload: post}, nil
}

// FinalizeReviewMedia validates and sanitizes a staged public photo:
// signature check, decode with bomb guard, re-encode (drops EXIF/GPS), copy
// to the public bucket, atomically mark ready with the verification upgrade,
// and finally remove the private staging object.
func (s *Service) FinalizeReviewMedia(ctx context.Context, uploadID, userID uuid.UUID) (uuid.UUID, string, error) {
	if s.store == nil {
		return uuid.Nil, "", errStorageDisabled
	}
	var (
		reviewID     uuid.UUID
		objectKey    string
		stagingKey   string
		contentType  string
		status       string
		createdAt    time.Time
		processingAt *time.Time
	)
	err := s.pool.QueryRow(ctx, `
		SELECT review_id, object_key, coalesce(staging_key, object_key), content_type,
			status, created_at, processing_started_at
		FROM review_media WHERE id = $1`, uploadID).
		Scan(&reviewID, &objectKey, &stagingKey, &contentType, &status, &createdAt, &processingAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, "", web.ErrNotFound("upload")
	}
	if err != nil {
		return uuid.Nil, "", fmt.Errorf("loading staged media: %w", err)
	}
	if err := s.requireOwnReview(ctx, reviewID, userID); err != nil {
		return uuid.Nil, "", err
	}
	if status == "ready" {
		return uploadID, objectKey, nil
	}
	if status == "processing" {
		if processingAt != nil && time.Since(*processingAt) <= FinalizeWindow {
			return uuid.Nil, "", web.ErrConflict("this upload is being finalized")
		}
		tag, err := s.pool.Exec(ctx, `
			UPDATE review_media SET status = 'staged', processing_started_at = NULL
			WHERE id = $1 AND status = 'processing' AND processing_started_at < $2`,
			uploadID, time.Now().UTC().Add(-FinalizeWindow))
		if err != nil {
			return uuid.Nil, "", fmt.Errorf("recovering interrupted media finalization: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return uuid.Nil, "", web.ErrConflict("this upload is being finalized")
		}
		status = "staged"
	}
	if status != "staged" {
		return uuid.Nil, "", web.ErrConflict("this upload is already finalized")
	}
	if time.Since(createdAt) > FinalizeWindow {
		if err := s.cleanupStaleUploads(ctx, reviewID); err != nil {
			return uuid.Nil, "", err
		}
		return uuid.Nil, "", &web.Error{Status: 410, Code: web.CodeGone, Message: "upload window expired; request a new upload"}
	}
	claimed, err := s.pool.Exec(ctx, `
		UPDATE review_media SET status = 'processing', processing_started_at = now()
		WHERE id = $1 AND status = 'staged'`, uploadID)
	if err != nil {
		return uuid.Nil, "", fmt.Errorf("claiming media finalization: %w", err)
	}
	if claimed.RowsAffected() == 0 {
		return uuid.Nil, "", web.ErrConflict("this upload is being finalized")
	}
	resetClaim := true
	defer func() {
		if !resetClaim {
			return
		}
		resetCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
		defer cancel()
		if _, err := s.pool.Exec(resetCtx, `
			UPDATE review_media SET status = 'staged', processing_started_at = NULL
			WHERE id = $1 AND status = 'processing'`, uploadID); err != nil {
			slog.ErrorContext(resetCtx, "failed to release media finalization claim", "upload_id", uploadID, "error", err)
		}
	}()

	clean, thumb, format, err := s.sanitizeImage(ctx, stagingKey, contentType)
	if err != nil {
		return uuid.Nil, "", err
	}
	finalKey := fmt.Sprintf("reviews/%s/%s.%s", reviewID, uploadID, format)
	finalType := "image/" + map[string]string{"jpg": "jpeg", "png": "png"}[format]
	if err := s.store.Put(ctx, s.publicBucket, finalKey, bytes.NewReader(clean), int64(len(clean)), finalType); err != nil {
		return uuid.Nil, "", fmt.Errorf("writing public media: %w", err)
	}

	// The thumbnail is an optimization, not the deliverable: if it fails to
	// upload, publish the photo anyway and let readers fall back to the full
	// image rather than losing the upload.
	var thumbKey *string
	if len(thumb) > 0 {
		key := fmt.Sprintf("reviews/%s/%s_thumb.%s", reviewID, uploadID, format)
		if err := s.store.Put(ctx, s.publicBucket, key, bytes.NewReader(thumb), int64(len(thumb)), finalType); err != nil {
			slog.WarnContext(ctx, "failed to write media thumbnail",
				"upload_id", uploadID, "object_key", key, "error", err)
		} else {
			thumbKey = &key
		}
	}
	if err := database.InTx(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE review_media SET object_key = $2, content_type = $3, size_bytes = $4,
				thumb_key = $5, status = 'ready', processing_started_at = NULL
			WHERE id = $1 AND status = 'processing'`, uploadID, finalKey, finalType, len(clean), thumbKey)
		if err != nil {
			return fmt.Errorf("marking media ready: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return web.ErrConflict("media finalization state changed; retry")
		}
		return s.reviewsRepo.UpgradeVerificationTx(ctx, tx, reviewID, reviews.VerifyMedia)
	}); err != nil {
		// The public copies are already written but nothing references
		// them. A retry would overwrite them (the keys are fixed per
		// upload), but an abandoned upload would leave publicly readable
		// images behind, so remove them now.
		s.removePublicObjects(ctx, uploadID, finalKey, thumbKey)
		return uuid.Nil, "", err
	}
	resetClaim = false

	removeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := s.store.Remove(removeCtx, s.privateBucket, stagingKey); err != nil {
		// The ready row retains staging_key so a later presign can retry this
		// cleanup without affecting the valid public object.
		slog.WarnContext(removeCtx, "failed to remove finalized staging object",
			"upload_id", uploadID, "object_key", stagingKey, "error", err)
	} else if _, err := s.pool.Exec(removeCtx, `
		UPDATE review_media SET staging_key = NULL
		WHERE id = $1 AND status = 'ready' AND staging_key = $2`, uploadID, stagingKey); err != nil {
		slog.WarnContext(removeCtx, "failed to record staging object cleanup",
			"upload_id", uploadID, "object_key", stagingKey, "error", err)
	}
	return uploadID, finalKey, nil
}

// sanitizeImage downloads a staged object, verifies its magic bytes match the
// declared type, decodes it defensively, and re-encodes it clean. It also
// returns a downscaled thumbnail, which is nil when the image is already
// small enough not to need one.
func (s *Service) sanitizeImage(ctx context.Context, key, declaredType string) ([]byte, []byte, string, error) {
	obj, err := s.store.Get(ctx, s.privateBucket, key)
	if err != nil {
		return nil, nil, "", &web.Error{Status: 422, Code: web.CodeUploadInvalid,
			Message: "the uploaded file was not found; upload before finalizing", Internal: err}
	}
	defer func() { _ = obj.Close() }()
	raw, err := io.ReadAll(io.LimitReader(obj, MaxUploadBytes+1))
	if err != nil {
		return nil, nil, "", fmt.Errorf("reading staged object: %w", err)
	}
	if len(raw) > MaxUploadBytes || len(raw) < MinUploadBytes {
		return nil, nil, "", uploadInvalid("file size out of bounds")
	}
	if SniffImageType(raw) != declaredType {
		return nil, nil, "", uploadInvalid("file content does not match its declared type")
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return nil, nil, "", uploadInvalid("file is not a decodable image")
	}
	if !dimensionsOK(cfg) {
		return nil, nil, "", uploadInvalid("image dimensions out of bounds")
	}
	release, err := s.acquireDecode(ctx)
	if err != nil {
		return nil, nil, "", err
	}
	defer release()
	img, format, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, nil, "", uploadInvalid("file is not a decodable image")
	}
	var ext string
	switch format {
	case "jpeg":
		ext = "jpg"
	case "png":
		ext = "png"
	default:
		return nil, nil, "", uploadInvalid("unsupported image format")
	}

	// Re-encoding from the decoded pixel data drops every metadata segment
	// (EXIF, GPS, XMP) by construction.
	clean, err := encodeImage(img, ext, fullJPEGQuality)
	if err != nil {
		return nil, nil, "", fmt.Errorf("re-encoding image: %w", err)
	}

	// A thumbnail is only worth storing when it is actually smaller; an
	// upload already within the bound is served as-is.
	var thumb []byte
	if scaled := thumbnail(img, ThumbMaxEdge); scaled != img {
		thumb, err = encodeImage(scaled, ext, thumbJPEGQuality)
		if err != nil {
			return nil, nil, "", fmt.Errorf("encoding thumbnail: %w", err)
		}
	}
	return clean, thumb, ext, nil
}

func uploadInvalid(msg string) *web.Error {
	return &web.Error{Status: 422, Code: web.CodeUploadInvalid, Message: msg}
}

// SniffImageType detects the real content type from magic bytes. Exported for
// fuzz testing.
func SniffImageType(b []byte) string {
	switch {
	case len(b) >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF:
		return "image/jpeg"
	case len(b) >= 8 && bytes.Equal(b[:8], []byte{0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A}):
		return "image/png"
	case len(b) >= 12 && bytes.Equal(b[:4], []byte("RIFF")) && bytes.Equal(b[8:12], []byte("WEBP")):
		return "image/webp"
	default:
		return ""
	}
}

// removePublicObjects best-effort deletes public objects written for an
// upload whose database update failed.
func (s *Service) removePublicObjects(ctx context.Context, uploadID uuid.UUID, finalKey string, thumbKey *string) {
	keys := []string{finalKey}
	if thumbKey != nil {
		keys = append(keys, *thumbKey)
	}
	removeCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	for _, key := range keys {
		if err := s.store.Remove(removeCtx, s.publicBucket, key); err != nil {
			slog.WarnContext(removeCtx, "failed to remove unreferenced public media",
				"upload_id", uploadID, "object_key", key, "error", err)
		}
	}
}

// PresignEvidence stages a private verification-evidence upload.
func (s *Service) PresignEvidence(ctx context.Context, reviewID, userID uuid.UUID, kind, contentType string) (UploadTicket, error) {
	if s.store == nil {
		return UploadTicket{}, errStorageDisabled
	}
	if !EvidenceKinds[kind] {
		return UploadTicket{}, web.ErrValidation("invalid evidence").WithDetail("kind", "unsupported evidence kind")
	}
	ext, ok := evidenceContentTypes[contentType]
	if !ok {
		return UploadTicket{}, web.ErrValidation("invalid evidence").
			WithDetail("content_type", "must be image/jpeg, image/png, or image/webp")
	}
	if err := s.requireOwnReview(ctx, reviewID, userID); err != nil {
		return UploadTicket{}, err
	}
	if err := s.cleanupStaleUploads(ctx, reviewID); err != nil {
		return UploadTicket{}, err
	}
	var count int
	if err := s.pool.QueryRow(ctx, `
		SELECT count(*) FROM review_evidence
		WHERE review_id = $1 AND status <> 'rejected'`, reviewID).Scan(&count); err != nil {
		return UploadTicket{}, fmt.Errorf("counting evidence: %w", err)
	}
	if count >= MaxEvidencePerReview {
		return UploadTicket{}, web.ErrConflict(fmt.Sprintf("at most %d evidence files per review", MaxEvidencePerReview))
	}

	id := uuid.New()
	key := fmt.Sprintf("evidence/%s/%s.%s", reviewID, id, ext)
	post, err := s.store.PresignUpload(ctx, s.privateBucket, key, contentType, MinUploadBytes, MaxUploadBytes, PresignTTL)
	if err != nil {
		return UploadTicket{}, fmt.Errorf("presigning evidence upload: %w", err)
	}
	if _, err := s.pool.Exec(ctx, `
		INSERT INTO review_evidence (id, review_id, kind, object_key, content_type, status)
		VALUES ($1, $2, $3, $4, $5, 'staged')`, id, reviewID, kind, key, contentType); err != nil {
		return UploadTicket{}, fmt.Errorf("recording staged evidence: %w", err)
	}
	return UploadTicket{UploadID: id, Upload: post}, nil
}

// FinalizeEvidence verifies the staged private object (signature + size) and
// marks it submitted for moderator verification. The original is preserved
// unmodified and remains private.
func (s *Service) FinalizeEvidence(ctx context.Context, evidenceID, userID uuid.UUID) error {
	if s.store == nil {
		return errStorageDisabled
	}
	var (
		reviewID    uuid.UUID
		key         string
		contentType string
		status      string
		createdAt   time.Time
	)
	err := s.pool.QueryRow(ctx, `
		SELECT review_id, object_key, content_type, status, created_at
		FROM review_evidence WHERE id = $1`, evidenceID).
		Scan(&reviewID, &key, &contentType, &status, &createdAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return web.ErrNotFound("evidence")
	}
	if err != nil {
		return fmt.Errorf("loading staged evidence: %w", err)
	}
	if err := s.requireOwnReview(ctx, reviewID, userID); err != nil {
		return err
	}
	if status != "staged" {
		return web.ErrConflict("this evidence is already submitted")
	}
	if time.Since(createdAt) > FinalizeWindow {
		if err := s.cleanupStaleUploads(ctx, reviewID); err != nil {
			return err
		}
		return &web.Error{Status: 410, Code: web.CodeGone, Message: "upload window expired; request new evidence upload"}
	}

	obj, err := s.store.Get(ctx, s.privateBucket, key)
	if err != nil {
		return uploadInvalid("the uploaded file was not found; upload before finalizing")
	}
	defer func() { _ = obj.Close() }()
	head, err := io.ReadAll(io.LimitReader(obj, 16))
	if err != nil {
		return fmt.Errorf("reading evidence head: %w", err)
	}
	if SniffImageType(head) != contentType {
		return uploadInvalid("file content does not match its declared type")
	}
	info, err := s.store.Stat(ctx, s.privateBucket, key)
	if err != nil {
		return fmt.Errorf("checking evidence object: %w", err)
	}
	if info.Size < MinUploadBytes || info.Size > MaxUploadBytes {
		return uploadInvalid("file size out of bounds")
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE review_evidence SET status = 'submitted', size_bytes = $2 WHERE id = $1`,
		evidenceID, info.Size); err != nil {
		return fmt.Errorf("marking evidence submitted: %w", err)
	}
	return nil
}

// EvidenceItem is what the owner and moderators see. AccessURL is a
// short-lived presigned GET; it is never included in public responses.
type EvidenceItem struct {
	ID        uuid.UUID `json:"id"`
	ReviewID  uuid.UUID `json:"review_id"`
	Kind      string    `json:"kind"`
	Status    string    `json:"status"`
	Note      string    `json:"note,omitempty"`
	CreatedAt time.Time `json:"created_at"`
	AccessURL string    `json:"access_url,omitempty"`
}

// ListEvidence returns a review's evidence for its owner or a moderator,
// with presigned access URLs when includeURLs is set.
func (s *Service) ListEvidence(ctx context.Context, reviewID uuid.UUID, includeURLs bool) ([]EvidenceItem, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, review_id, kind, object_key, status, note, created_at
		FROM review_evidence WHERE review_id = $1 AND status <> 'staged'
		ORDER BY created_at`, reviewID)
	if err != nil {
		return nil, fmt.Errorf("querying evidence: %w", err)
	}
	defer rows.Close()
	var out []EvidenceItem
	var keys []string
	for rows.Next() {
		var it EvidenceItem
		var key string
		if err := rows.Scan(&it.ID, &it.ReviewID, &it.Kind, &key, &it.Status, &it.Note, &it.CreatedAt); err != nil {
			return nil, fmt.Errorf("scanning evidence: %w", err)
		}
		out = append(out, it)
		keys = append(keys, key)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterating evidence: %w", err)
	}
	if includeURLs && s.store != nil {
		for i := range out {
			u, err := s.store.PresignGet(ctx, s.privateBucket, keys[i], 10*time.Minute)
			if err != nil {
				return nil, fmt.Errorf("presigning evidence access: %w", err)
			}
			out[i].AccessURL = u
		}
	}
	return out, nil
}
