# xg-ponwrt-build

GitHub Actions build for the Nokia XG-040G-MD PonWrt firmware
(pbs05/ponwrt, single device `nokia_xg-040g-md-ubi`).

## How to run

Actions → **build-ponwrt-xg040gmd** → Run workflow.

Inputs:

- `ponwrt_ref` — ponwrt commit to build. Default is the locked commit
  `22ef18f93797d21144bf9d47aac69e314372ee30` (build #6 rebase,
  2026-12-20; kernel 6.18.67).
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

## pond r8 patch (integrated)

The image ships pond **0.3.0-r8**, not the stock feed pond. After the feeds
are installed, the workflow pins the `pon_userspace` feed to
`c5c145a5dd551d78ae6384627b3257d3809ffdff` and applies
`patches-pond/pond-r8.patch` with `patch -p1`. Upstream merged the Huawei
vendor-ME work (PR #17) that r7 carried, so r8 is only the remaining local
fixes ported forward: r4 (priority-queue attributes 4/5 and scheduler
pointer) and r6 (Huawei 8-byte Traffic Descriptor Create tolerance, VEIP
bridge-port resolution), bumping the package to `PKG_RELEASE:=8`.
Post-patch greps verify both fixes, and the manifest gate requires
`airoha-pond - 0.3.0-r8`. MBI overrun recovery is upstream drivers #21
(rate-limited MAC recovery); the local #49 patch was retired in build #6.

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

## Build #7 (2026-12-31)

Triggered early by drivers PR #26 (two-stage MBI soft-reset recovery,
real-machine verified on AN7581 + Huawei XG-PON). Same ponwrt pin
22ef18f9 / userspace c5c145a5 / drivers bea1486f as build #6.

- FullCone removed entirely: no kmod-nft-fullcone, no sonic, standard
  masquerade (nft-fullcone global mapping misdelivers DNS across VLANs).
- pond r9: userspace PR #21 + PR #25 + czghzh ME350/single-GEM/309-310
  + r8 fixes; cargo test gate in CI.
- drivers: PR #25 (PLOAM O5 regression) + PR #26 (MBI recovery) +
  PR #7 (EN7572 BOB). rx_mbi_threshold baked to 32 via
  overlay/etc/modules.conf (PR #26 default 100; 32 = field calibration,
  stall gating limits false triggers).
- ponwrt PR #158 (PPE IPv6 smac), #162 (GSW PHY polling),
  #167 (SkyHigh NAND robust read), #159 port@6 asym-pause.
- Gates: manifest pond r9, no fullcone, uhttpd fixed build
  (GHSA-788h-w5m4-j5xv), modules.conf threshold line.
