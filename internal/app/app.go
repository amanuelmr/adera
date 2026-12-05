// Package app wires every module into the HTTP API. It is shared by cmd/api
// and the integration test harness.
package app

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/time/rate"

	"github.com/kudosay-platform/backend/internal/admin"
	"github.com/kudosay-platform/backend/internal/appversion"
	"github.com/kudosay-platform/backend/internal/auth"
	"github.com/kudosay-platform/backend/internal/businesses"
	"github.com/kudosay-platform/backend/internal/categories"
	"github.com/kudosay-platform/backend/internal/claims"
	"github.com/kudosay-platform/backend/internal/locations"
	"github.com/kudosay-platform/backend/internal/media"
	"github.com/kudosay-platform/backend/internal/moderation"
	"github.com/kudosay-platform/backend/internal/notifications"
	"github.com/kudosay-platform/backend/internal/pages"
	"github.com/kudosay-platform/backend/internal/platform/config"
	"github.com/kudosay-platform/backend/internal/platform/ratelimit"
	"github.com/kudosay-platform/backend/internal/platform/security"
	"github.com/kudosay-platform/backend/internal/platform/storage"
	"github.com/kudosay-platform/backend/internal/platform/web"
	"github.com/kudosay-platform/backend/internal/privacy"
	"github.com/kudosay-platform/backend/internal/ratings"
	"github.com/kudosay-platform/backend/internal/reviews"
	"github.com/kudosay-platform/backend/internal/search"
	"github.com/kudosay-platform/backend/internal/targets"
	"github.com/kudosay-platform/backend/internal/users"
)

// PrivacyFiles says where users' stored files live, for export and erasure.
func PrivacyFiles(cfg config.Config, store storage.Store) privacy.Files {
	return privacy.Files{
		Store:         store,
		PrivateBucket: cfg.StoragePrivateBucket,
		PublicBucket:  cfg.StoragePublicBucket,
		PublicBaseURL: cfg.StoragePublicBaseURL,
	}
}

// BuildAPI constructs the fully-wired HTTP handler.
func BuildAPI(cfg config.Config, pool *pgxpool.Pool, store storage.Store, provider auth.Provider) http.Handler {
	hasher := security.NewHasher(security.Argon2Params{
		MemoryKiB:   cfg.ArgonMemoryKiB,
		Iterations:  cfg.ArgonIterations,
		Parallelism: cfg.ArgonParallelism,
	})
	tokens := security.NewTokenManager(cfg.JWTSecret, cfg.AccessTokenTTL)

	limiter := func(k *ratelimit.Keyed) ratelimit.Limiter {
		if cfg.RateLimitEnabled {
			return k
		}
		k.Close()
		return ratelimit.Unlimited{}
	}
	authLimits := auth.Limits{
		IP:      limiter(ratelimit.PerMinute(30)),
		Account: limiter(ratelimit.PerMinute(5)),
		OTP:     limiter(ratelimit.PerMinute(5)),
	}
	reviewLimiter := limiter(ratelimit.PerMinute(10))
	reportLimiter := limiter(ratelimit.PerMinute(10))
	// Ten place submissions a day per account, refilling continuously.
	targetSubmitLimiter := limiter(ratelimit.NewKeyed(rate.Limit(10.0/86400.0), 10))
	presignLimiter := limiter(ratelimit.NewKeyed(rate.Limit(20.0/3600.0), 20))
	searchLimiter := limiter(ratelimit.NewKeyed(2, 10))

	usersRepo := users.NewRepo(pool)
	notificationSvc := notifications.NewService(pool)
	privacySvc := privacy.NewService(pool, notificationSvc, PrivacyFiles(cfg, store))
	authSvc := auth.NewService(pool, usersRepo, hasher, tokens, security.NewCodeHasher(cfg.JWTSecret), provider, cfg.RefreshTokenTTL, cfg.SessionMaxLifetime)
	categoriesRepo := categories.NewRepo(pool)
	locationsRepo := locations.NewRepo(pool)
	bizRepo := businesses.NewRepo(pool, notificationSvc)
	targetsRepo := targets.NewRepo(pool, cfg.StoragePublicBaseURL)
	reviewsRepo := reviews.NewRepo(pool, cfg.StoragePublicBaseURL, notificationSvc)
	ratingsRepo := ratings.NewRepo(pool)
	searchRepo := search.NewRepo(pool, cfg.StoragePublicBaseURL)
	mediaSvc := media.NewService(pool, store, reviewsRepo, cfg.StoragePrivateBucket, cfg.StoragePublicBucket)
	claimsSvc := claims.NewService(pool, notificationSvc)
	moderationSvc := moderation.NewService(pool, reviewsRepo, targetsRepo, notificationSvc)
	adminSvc := admin.NewService(pool, usersRepo)

	mux := http.NewServeMux()
	auth.NewHandler(authSvc, authLimits, cfg.ClientIPSource).Routes(mux)
	users.NewHandler(usersRepo).Routes(mux)
	notifications.NewHandler(notificationSvc).Routes(mux)
	privacy.NewHandler(privacySvc).Routes(mux)
	categories.NewHandler(categoriesRepo).Routes(mux)
	locations.NewHandler(locationsRepo).Routes(mux)
	businesses.NewHandler(bizRepo).Routes(mux)
	targets.NewHandler(targetsRepo, bizRepo, usersRepo, targetSubmitLimiter).Routes(mux)
	var signalHasher *reviews.SignalHasher
	if cfg.SignalHashKey != "" {
		signalHasher = reviews.NewSignalHasher(cfg.SignalHashKey, cfg.ClientIPSource)
	}
	reviews.NewHandler(reviewsRepo, reviewLimiter, signalHasher).Routes(mux)
	ratings.NewHandler(ratingsRepo).Routes(mux)
	search.NewHandler(searchRepo, searchLimiter, cfg.ClientIPSource).Routes(mux)
	media.NewHandler(mediaSvc, presignLimiter).Routes(mux)
	claims.NewHandler(claimsSvc).Routes(mux)
	moderation.NewHandler(moderationSvc, mediaSvc, reportLimiter).Routes(mux)
	admin.NewHandler(adminSvc, cfg.ClientIPSource).Routes(mux)
	appversion.NewHandler(appversion.Policy{
		Android: appversion.Gate{
			MinimumSupported: cfg.AndroidMinVersion,
			Latest:           cfg.AndroidLatestVersion,
			StoreURL:         cfg.AndroidStoreURL,
		},
		IOS: appversion.Gate{
			MinimumSupported: cfg.IOSMinVersion,
			Latest:           cfg.IOSLatestVersion,
			StoreURL:         cfg.IOSStoreURL,
		},
	}).Routes(mux)
	registerDocs(mux)

	// The embedded templates are code, not input: failing to parse them is a
	// build defect, surfaced at startup (and by every test that builds the API).
	webPages, err := pages.NewHandler(
		pages.Dependencies{Targets: targetsRepo, Ratings: ratingsRepo, Reviews: reviewsRepo, Categories: categoriesRepo},
		pages.Config{
			BaseURL:              cfg.BaseURL,
			StoragePublicBaseURL: cfg.StoragePublicBaseURL,
			AndroidStoreURL:      cfg.AndroidStoreURL,
			AndroidPackage:       cfg.AndroidPackage,
			AndroidCertSHA256s:   cfg.AndroidCertSHA256s,
			PrivacyContact:       cfg.PrivacyContactEmail,
		})
	if err != nil {
		panic(err)
	}
	webPages.Routes(mux)

	// Operational endpoints. /metrics is served by web.MetricsEndpoint, ahead
	// of user authentication.
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		web.Respond(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /ready", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(pingCtx); err != nil {
			web.RespondError(w, r, &web.Error{Status: http.StatusServiceUnavailable,
				Code: "not_ready", Message: "database unavailable", Internal: err})
			return
		}
		web.Respond(w, http.StatusOK, map[string]string{"status": "ready"})
	})

	return web.Chain(mux,
		web.Recover,
		web.RequestID,
		web.Metrics,
		web.Logging,
		web.SecureHeaders(cfg.Env == config.EnvProduction),
		web.MetricsEndpoint(cfg.MetricsToken, cfg.Env != config.EnvProduction),
		web.CORS(cfg.CORSAllowedOrigins),
		timeoutMiddleware(cfg.DatabaseQueryTimeout),
		web.Authenticate(authSvc.VerifyAccess),
		web.PublicCache,
	)
}

// timeoutMiddleware bounds each request's context so downstream database
// calls inherit a deadline.
func timeoutMiddleware(d time.Duration) web.Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), d)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}
