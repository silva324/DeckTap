# The website

A front page for speakers, with a pretend talk to try, and a how-to, both in English, Portuguese
and French. Plain files, no dependencies, no trackers, no cookies, and nothing loaded from other sites.

```sh
node build.mjs              # writes dist/
node build.mjs --preview    # also writes preview.html, every page in one file,
                            # before and after there is something to download
```

| File | Holds |
| --- | --- |
| `site.mjs` | The site's address |
| `channels.mjs` | Where people can get the app: one address per channel, empty until it exists |
| `words/` | Every word visitors read, one file per language |
| `style.css`, `talk.js` | Look, and the pretend talk |

## Rules for the words

- Claim only what a released version does. Nothing about updates until they are signed.
- No reviews, ratings or numbers of users that aren't real.
- Name no person and link to no personal account.
- The Volaro name and logo (`volaro-lockup.svg`) are not covered by the repository's MIT licence.

## Going live

Cloudflare Pages builds this folder from `main` (root `site`, command `node build.mjs`, output
`dist`). The Pages project doesn't exist yet. Before creating it:

- A release must include the fix that stops the tunnel in local network mode (#63). The pages say
  that mode uses no tunnel.
- Check that the phone web app is at its own address, not the site's.
