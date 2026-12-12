#!/bin/bash
# Tests release/Yadnegar.html in a Chromium with no window that plays a Pixel 7 phone.
# Its camera is Chromium's own fake camera (a green picture with a turning circle).
# Needs Node.js and Playwright:  npm install -g playwright && npx playwright install chromium
cd "$(dirname "$0")/.."
python3 web/build.py
mkdir -p testing/results/web
NODE_PATH=$(npm root -g) node web/test/web-test.js "$PWD/testing/results/web"
