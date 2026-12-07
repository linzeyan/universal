#!/opt/homebrew/bin/bash
# Purpose: download the raw source files for the data pipeline into data/raw/ (gitignored).
# Usage:   /opt/homebrew/bin/bash scripts/data/fetch.sh </dev/null
#          Existing non-empty files are skipped; delete a file to re-download it.
#          Then run: uv run --with numpy --with pillow --with astropy python -I scripts/data/build.py
# Needs:   curl, network access. The Planck map is ~2 GB. Downloads are resumable (.part files).
# Sources and licenses: see docs/data-sources.md (dev_docs/universal/data-sources.md).

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
RAW="$ROOT/data/raw"
mkdir -p "$RAW/logs" "$RAW/tex"
FAIL=0

get() { # get <url> <dest relative to data/raw>
  local url="$1" dest="$RAW/$2"
  if [ -s "$dest" ]; then echo "skip   $2"; return; fi
  echo "fetch  $2  <- $url"
  curl -fL --retry 3 --connect-timeout 30 -C - -A "universe-data-pipeline/1.0" -o "$dest.part" "$url"
  local code=$?
  if [ $code -eq 0 ]; then /bin/mv -f "$dest.part" "$dest"; else echo "FAILED ($code) $2"; FAIL=$((FAIL+1)); fi
}

# 1. Gaia EDR3 colour of the sky, equirectangular 4000x2000
get "https://sci.esa.int/documents/33580/35361/Gaia_EDR3_flux_cartesian_4k.png/4648ec09-6c63-47a5-d0da-3ab3e0b42afe?version=1.0&t=1606986362680&download=true" gaia_4k.png

# 2. HYG v4.4 (Codeberg is the live home; the GitHub copy is archived at v4.1)
get "https://codeberg.org/astronexus/hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz" hyg_v44.csv.gz
get "https://codeberg.org/astronexus/hyg/raw/branch/main/data/hyg/README.md" hyg_README.md
get "https://codeberg.org/astronexus/hyg/raw/branch/main/LICENSE" hyg_LICENSE

# 3. Harris globular cluster catalog (2010 edition)
get "https://physwww.mcmaster.ca/~harris/mwgc.dat" mwgc.dat
get "https://physwww.mcmaster.ca/~harris/mwgc.ref" mwgc.ref

# 4/5. McConnachie 2012 (VizieR for M31 row and morphological types + author update at CADC) and 2MRS (VizieR; the Strasbourg host rejected this client, so the CfA mirror is used)
VIZ="https://vizier.cfa.harvard.edu/viz-bin/asu-tsv"
get "$VIZ?-source=J/AJ/144/4/catalog&-out.max=unlimited&-out.meta=h" mcconnachie2012.tsv
CADC="https://www.cadc-ccda.hia-iha.nrc-cnrc.gc.ca/files/vault/PANDAS/NearbyGals"
get "$CADC/NearbyGalaxies_Jan2021_PUBLIC.fits" NearbyGalaxies_Jan2021_PUBLIC.fits
get "$CADC/Update.log" Update.log
get "$CADC/References.dat" References.dat
get "$CADC/Comments.dat" Comments.dat
get "$VIZ?-source=J/ApJS/199/26/table3&-out.max=unlimited&-out.meta=h" 2mrs.tsv

# 7. Solar System Scope 2K textures
SSS="https://www.solarsystemscope.com/textures/download"
for n in sun mercury venus_surface venus_atmosphere earth_daymap earth_nightmap earth_clouds moon mars jupiter saturn uranus neptune; do
  get "$SSS/2k_$n.jpg" "tex/2k_$n.jpg"
done
get "$SSS/2k_saturn_ring_alpha.png" tex/2k_saturn_ring_alpha.png

# 8. JPL planetary satellite mean elements + physical parameters
get "https://ssd.jpl.nasa.gov/sats/elem/" jpl_sat_elem.html
get "https://ssd.jpl.nasa.gov/sats/phys_par/" jpl_sat_phys_par.html

# 9. Reid et al. 2019 (arXiv:1910.03357): PDF and TeX source
get "https://arxiv.org/pdf/1910.03357" reid2019.pdf
get "https://arxiv.org/e-print/1910.03357" reid2019_src.tar.gz

# 6. Planck PR3 SMICA CMB map (Galactic, HEALPix Nside 2048, NESTED, 10 columns)
get "https://irsa.ipac.caltech.edu/data/Planck/release_3/all-sky-maps/maps/component-maps/cmb/COM_CMB_IQU-smica_2048_R3.00_full.fits" planck_smica_2048.fits

echo "fetch done, failures=$FAIL"
exit $FAIL
