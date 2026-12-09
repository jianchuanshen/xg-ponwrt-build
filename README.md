# xg-ponwrt-build

GitHub Actions build for the Nokia XG-040G-MD PonWrt firmware
(pbs05/ponwrt, single device `nokia_xg-040g-md-ubi`).

## How to run

Actions → **build-ponwrt-xg040gmd** → Run workflow.

Inputs:

- `ponwrt_ref` — ponwrt commit to build. Default is the locked commit
  `f6977f2947eb355b106470354feae3d14868fbdd`, the exact source of the
  accepted 2026-11-23 build (rebuild #3, running on the device now).
- `ref_label` — suffix for the artifact name.

Artifacts (90-day retention): sysupgrade.itb, initramfs-recovery.itb,
manifest, sha256sums and the effective .config.

## What the workflow enforces

- `config.seed` is the **actual .config of the accepted build**
  (archived from that build; 272 packages, single device).
- A config gate fails the run fast if any must-stay-`=y` package is demoted
  to `=m` by defconfig: the PON six (`kmod-airoha-pon-frontend`,
  `kmod-airoha-xpon`, `airoha-ponctl`, `airoha-pond`, `airoha-pon-debug`,
  `luci-app-pon`) plus `kmod-airoha-en7572`, `kmod-phy-airoha-en8811h`,
  `airoha-en8811h-firmware`, `luci-theme-bootstrap`. This encodes the
  rebuild #1/#3 lesson: board packages silently demoted to `=m` produced
  firmware with a dead optical frontend / dead 2.5G PHY.
- A manifest gate after the build repeats the check on the produced
  manifest and rejects any zh-cn package (LuCI stays English;
  `default-settings-chn` stays deselected).
- Default LAN is 192.168.63.1: the workflow patches the airoha board.d
  `ucidef_set_interface "lan"` ipaddr (primary, as in the accepted build)
  and ships `overlay/etc/uci-defaults/99-lan-ip` as the fallback.

## pond r7 patch (integrated)

The image ships pond **0.3.0-r7**, not the stock feed pond. After the feeds
are installed, the workflow pins the `pon_userspace` feed to
`a903fcc80f4b89f9b9e59a02d3ba1fc5550819a5` (the base the patch was built
against, still the upstream HEAD) and applies `patches-pond/pond-r7.patch`
with `patch -p1`. The patch is the r6 fixes (Huawei 8-byte Traffic
Descriptor Create tolerance, VEIP bridge-port resolution) plus PR #17
(Huawei vendor MEs 0xfff9 / 0xffb1, ANI-G entity 1, accept OLT-created
65330 / 65346), and it bumps the package to `PKG_RELEASE:=7` itself.
Post-patch greps verify both, and the manifest gate requires
`airoha-pond - 0.3.0-r7`. This replaces the old flow of side-loading the
r7 .apk over a stock image.

## Feed pinning and snapshots

Upstream `feeds.conf.default` pins nothing, so feed contents drift between
builds (the immortalwrt packages/luci feeds are the visible source of small
version bumps). The workflow pins the two PON feeds to the frozen upstream
HEADs the accepted work is based on — `pon_userspace` at
`a903fcc80f4b89f9b9e59a02d3ba1fc5550819a5`, `pon_drivers` at
`47ad31349807099cf84c8ca9fb1a3f10120ef9ee` — and records every feed's actual
HEAD and remote into `feed-heads.txt`, uploaded with the artifacts, so each
build states exactly which feed states went into it.

## CI-only deviations from the accepted build

- `CONFIG_CCACHE=y` is appended for iteration speed. It is a compiler
  cache and does not change the produced packages or manifest.
- Host is an x86-64 Ubuntu 24.04 runner (the accepted build ran on an
  aarch64 Debian host). OpenWrt cross-compiles; the manifest comparison
  is the fidelity gate, not bit-identical hashes.

## Notes

- Standard runners start with ~14 GB free; the workflow first removes
  preinstalled toolchains to reach ~40 GB. A full build takes roughly
  2–3.5 h; the job cap is 350 minutes.
- `dl/` and `.ccache` are cached between runs (10 GB cache limit).
