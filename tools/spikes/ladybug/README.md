# LadybugDB spike (07 · Assumption A2)

A throwaway check, not engine code: `a2-check.mjs` creates typed node tables, a relationship table that spans several node tables, a vector index with filtered search, a full-text index, and an export and import round trip, then prints PASS or FAIL per check.

Result on Nov 20, 2026, `lbug` 0.14.3 on Linux x64 (Node 22), extensions built from the package's bundled source: all six checks pass. Windows is not checked yet. Findings and follow-ups are in `blueprint/07-roadmap.md` § Assumptions to verify (A2, A9).

Run it:

```sh
npm install --no-save lbug@0.14.3
node tools/spikes/ladybug/a2-check.mjs                     # downloads the extensions with INSTALL
LBUG_EXT_DIR=<dir> node tools/spikes/ladybug/a2-check.mjs  # or loads local builds: <dir>/vector/build/libvector.lbug_extension, <dir>/fts/build/libfts.lbug_extension
```

To build the two extensions from the package's source (about 5 minutes on 4 cores; needs CMake, Ninja and a C++ compiler):

```sh
cd node_modules/lbug/lbug-source
cmake -B ../../../.lbug-build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_EXTENSIONS="vector;fts" -DBUILD_SHELL=FALSE -DBUILD_TESTS=FALSE
ninja -C ../../../.lbug-build lbug_vector_extension lbug_fts_extension
# LBUG_EXT_DIR is then node_modules/lbug/lbug-source/extension
```

## Local builds for `@ladybugdb/core` 0.22.3 (07 · Assumption A9)

The engine's current package ships no source, so a workstation (or CI sandbox) that cannot reach the vendor's extension server builds the two extensions from LadybugDB's repository at the package's tag, and points `CAI_LBUG_EXTENSION_DIR` at the result. Checked on Nov 21, 2026 on Linux x64 (Node 22, 4 cores, GCC, CMake, Ninja): the build takes about two minutes (85 steps), and all engine tests pass on the local builds.

```sh
git clone --depth 1 --branch v0.22.3 https://github.com/LadybugDB/ladybug lbug-src
git -C lbug-src submodule update --init --depth 1 extension
cmake -S lbug-src -B lbug-build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_EXTENSIONS="vector;fts" -DBUILD_SHELL=FALSE -DBUILD_TESTS=FALSE
ninja -C lbug-build lbug_vector_extension lbug_fts_extension
export CAI_LBUG_EXTENSION_DIR=$PWD/lbug-src/extension   # holds vector/build/ and fts/build/
```

Build from the tag that matches the installed `@ladybugdb/core` version.
