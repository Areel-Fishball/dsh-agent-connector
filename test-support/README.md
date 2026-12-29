# dsh-test-support

Neutral test tools: a browser-module table, a small DOM and React stand-in for client scripts, DSH primitives stand-ins,
an SDK binder, a scripted fake model, headless Chromium over DevTools, temp folders, waits and leak checks. Private,
test-only, never packed; no product file imports it.

- No dependency on another package of this repository, and no choice of a DSH: a caller passes the folder it needs.
- Each module says in its header what it gives; import it as `dsh-test-support/<module>`.

```bash
node scripts/test.mjs dsh-test-support
```
