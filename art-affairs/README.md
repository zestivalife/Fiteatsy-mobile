# Art Affair

An original workshop discovery, booking and management platform built with Next.js App Router, Tailwind CSS, Prisma, PostgreSQL and Vercel Blob.

## Start locally

```bash
cp .env.example .env
npm install
npx prisma db push
npm run db:seed
npm run dev
```

Open `http://localhost:3000` for the public site and `http://localhost:3000/dashboard/workshops` for workshop management.

If `DATABASE_URL` is not configured in development, the UI uses local workshop data for design review. Production intentionally fails closed without PostgreSQL so edits are never silently lost.

## Production

The canonical domain is `https://artaffair.online`. Configure `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `NEXT_PUBLIC_SITE_URL=https://artaffair.online` in the hosting platform. Run `npm run check` before release, apply the schema with `npm run db:deploy`, seed once with `npm run db:seed`, verify `/api/health`, then promote the tested deployment.

The dashboard, workshop mutation APIs and uploads require admin authentication. Search engines are blocked from dashboard and API paths.

## Architecture

- `app/page.tsx`: server-rendered, SEO-friendly public gallery
- `app/dashboard`: interactive collection workspace
- `app/api/artworks`: validated PostgreSQL create and status-update endpoints
- `components`: reusable brand, artwork, and navigation components
- `lib/data.ts`: typed repository boundary with safe preview fallback
- `prisma/schema.prisma`: PostgreSQL models and indexes
- `prisma/seed.ts`: development inventory

The generated abstract artwork treatments are code-native CSS compositions, avoiding external asset and licensing dependencies.
