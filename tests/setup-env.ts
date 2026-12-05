process.env.NODE_ENV ??= "test";
process.env.PORT ??= "4000";
process.env.DATABASE_URL ??=
  "postgresql://user:pass@localhost:5432/tchrists_test?sslmode=require";
process.env.DATABASE_URL_UNPOOLED ??=
  process.env.DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??=
  "test-access-secret-min-32-characters!!";
process.env.JWT_REFRESH_SECRET ??=
  "test-refresh-secret-min-32-characters!";
process.env.WEBSITE_API_KEY ??= "test-website-api-key-16";
process.env.CORS_ORIGINS ??= "http://localhost:3000";
process.env.LOG_LEVEL ??= "silent";
