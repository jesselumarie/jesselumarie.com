# jesselumarie.com

Personal website for Jesse Lumarie: a static landing page plus a
[Pelican](https://getpelican.com/)-generated blog, deployed to an S3 bucket
behind CloudFront.

## Repository layout

```
.
├── landing_page/    # Static HTML/CSS for the site root (https://jesselumarie.com)
│   ├── index.html   # Landing page (Bootstrap 3 + jQuery via CDN, Google Analytics)
│   ├── about/       # About page
│   └── *.png/.jpg   # Images and icons
├── blog/            # Pelican blog source (served at https://jesselumarie.com/blog)
│   ├── content/     # Blog posts (Markdown with Pelican metadata headers)
│   ├── pelicanconf.py   # Dev config (SITEURL, theme path, pagination)
│   ├── publishconf.py   # Production config (relative URLs, Atom feeds, deletes output dir)
│   └── Makefile     # Build/serve targets (`make html`, `make serve`, etc.)
├── pelican_theme/   # Custom Pelican theme (derived from the SoMA theme)
│   ├── templates/   # Jinja2 templates
│   └── static/      # Theme CSS/assets
└── .github/workflows/deploy.yml   # GitHub Actions build + deploy config
```

The landing pages are static. During deployment, `scripts/build_glass_html.py`
embeds the window styles, handwriting, small photographic previews, and initial
lighting in the Glass page so the first view arrives with the HTML.

## Prerequisites

```sh
pip install pelican markdown
```

Note: the configs date from the Python 2 era (`from __future__` imports) but
build fine under modern Pelican/Python 3 (verified with Pelican 4.x on
Python 3.14).

## Local development

All blog commands run from `blog/`:

```sh
cd blog
make html            # generate the site into blog/output/ using pelicanconf.py
make serve           # serve blog/output/ at http://localhost:8000
make regenerate      # rebuild on file changes
make clean           # remove blog/output/
make publish         # production build using publishconf.py
```

For the landing page, just open `landing_page/index.html` in a browser or
serve the directory with any static file server. To read the book at `/glass/`
locally, run `make -C blog html` from the repository root first. This also
refreshes the book from the About page and the published articles.

### Writing a blog post

Add a Markdown file to `blog/content/` with a Pelican metadata header:

```markdown
Title: My Post Title
Date: 2026-07-09
Category: Programming
Tags: python,web
Slug: my-post-title
Authors: Jesse Lumarie
Summary: One-line summary shown in the index and feeds.

Post body starts here...
```

The post will be published at `https://jesselumarie.com/blog/<slug>.html`.

## Deployment

Deployment is fully automated via GitHub Actions
(`.github/workflows/deploy.yml`) and runs on **pushes to `master`** (plus
manual runs via `workflow_dispatch`) — merging a PR to `master` deploys the
site. There are no tests.

What CI does:

1. Installs `pelican` and `markdown`.
2. Builds the blog with `make html` (from `blog/`).
3. Assembles a deploy directory: `landing_page/*` at the root and
   `blog/output/*` under `blog/`.
4. Syncs to S3 with `aws s3 sync ... s3://jesselumarie.com --delete`
   (**`--delete` removes anything in the bucket not present in the build**).
5. Invalidates the entire CloudFront distribution (`/*`).

Required repository secrets (GitHub → Settings → Secrets and variables →
Actions):

| Secret | Purpose |
|---|---|
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | AWS credentials for the S3 sync and CloudFront invalidation |
| `AWS_CLOUDFRONT_ID` | CloudFront distribution ID for cache invalidation |

## Gotchas for agents

- **Do not commit generated files.** `blog/output/` is gitignored, but
  `blog/__pycache__/` is not — delete it after local builds.
- `pelicanconf.py` hardcodes the production `SITEURL`; for local preview with
  correct links, uncomment the dev `SITEURL = ''` line (and re-comment before
  committing) or use `RELATIVE_URLS = True`.
- The theme lives at `../pelican_theme` relative to `blog/`, so blog builds
  must run from inside `blog/`.
- Because the S3 sync uses `--delete`, anything served on the live site must
  exist in this repo (under `landing_page/` or generated into `blog/output/`).

### Flatirons snow in Glass

The window's ridge texture is separate from the weather service's falling snow.
The daylight sampler reads a single dated [Boulder Flatiron Cam Davidson Mesa still](https://boulderflatironcam.com/louisville/)
three times per day and estimates bare, patchy, or covered from two fixed slopes.
This is a visual estimate, not snow depth or trail conditions. Dark, obscured,
stale, and ambiguous frames produce no update; the last accepted image reading
expires after 26 hours. The site publishes only a small derived JSON record, never
the image itself. The regular site deploy preserves that independently updated
object. Weather and time previews keep the latest valid terrain reading.
Without one, Glass uses the base ridge. Snow can still fall in front of it.

### Glass instant photos

Taking a photo and writing on the back stay local until **Send to Jesse**.
The relay accepts the original JPEG or a JSON body with the base64 photo and
a plain-text message of up to 280 characters. The note goes in the email body.
The site deploy is separate from the `glass-instant`
CloudFormation stack in `us-east-1`. To update the relay, set `ZONE` to the
public Route 53 zone ID for jesselumarie.com and `INBOX` to the verified SES
recipient. Use credentials for the site's AWS account.

```sh
aws cloudformation deploy --region us-east-1 --stack-name glass-instant \
  --template-file scripts/glass-instant.yaml --capabilities CAPABILITY_IAM \
  --parameter-overrides Zone="$ZONE" Inbox="$INBOX"
```

After initial creation, check that SES verified `prints.jesselumarie.com` and
that `PhotoUrl` matches the URL in `landing_page/glass/instant.js`. The endpoint
is public. Its role restricts mail to one sender and recipient. DynamoDB holds
expiring counters for a daily hash of the source IP (1 per minute, 4 per hour)
and a total of 30 per UTC day. The relay keeps no copy of the photos or notes.
