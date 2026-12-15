#!/usr/bin/env bash
set -euo pipefail

SOURCE="https://visionhr-public-report.vercel.app"
mkdir -p dist
cp index.html dist/index.html

curl --fail --location --silent --show-error --retry 3 "$SOURCE/VisionHR_Original_Modern_Website_Comparison_Report.pdf" -o dist/VisionHR_Original_Modern_Website_Comparison_Report.pdf
curl --fail --location --silent --show-error --retry 3 "$SOURCE/VisionHR_Original_Modern_Website_Comparison_Report.docx" -o dist/VisionHR_Original_Modern_Website_Comparison_Report.docx
curl --fail --location --silent --show-error --retry 3 "$SOURCE/VisionHR_Website_and_Portal_Infographic.png" -o dist/VisionHR_Website_and_Portal_Infographic.png

test -s dist/VisionHR_Original_Modern_Website_Comparison_Report.pdf
test -s dist/VisionHR_Original_Modern_Website_Comparison_Report.docx
test -s dist/VisionHR_Website_and_Portal_Infographic.png
echo "Public VisionHR report files staged:"
ls -lh dist
