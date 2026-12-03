# Releasing Arrakis

Arrakis checks the public `evans-kwofie/arrakis-releases` repository for signed desktop updates. The source repository remains private.

## One-time GitHub setup

Create a fine-grained personal access token that can access **only** `evans-kwofie/arrakis-releases`, with **Contents: Read and write** permission. Add it to the private `evans-kwofie/arrakis` repository as an Actions secret named `ARRAKIS_RELEASE_TOKEN`.

The updater signing key is already stored as the `TAURI_SIGNING_PRIVATE_KEY` Actions secret. Keep an offline backup of that key: losing it prevents existing installations from accepting future updates.

## Publish an update

1. Set the same semantic version in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
2. Commit and push the changes.
3. Create and push the matching tag, for example `git tag v0.2.1` followed by `git push origin v0.2.1`, or run **Publish Arrakis release** manually in GitHub Actions.
4. The workflow builds signed Windows and universal macOS updates and publishes `latest.json` to the public release repository.

The first updater-enabled build must be installed manually. Later releases are discovered automatically and can be installed from Arrakis.
