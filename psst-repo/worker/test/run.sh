#!/bin/sh
# Runs the API against an in-memory SQLite pretending to be D1. Needs Node 22.6+.
set -e
T=$(mktemp -d); mkdir -p "$T/lib"
cp worker/schema.ts "$T/"; cp worker/lib/*.ts "$T/lib/"
sed -i -E 's#from "(\.[^"]*)"#from "\1.ts"#' "$T/lib/api.ts"
cp worker/test/api-test.mjs "$T/test.mjs"; cp worker/test/owner-test.mjs "$T/owner-test.mjs"
cd "$T" && node --experimental-strip-types --no-warnings test.mjs && node --experimental-strip-types --no-warnings owner-test.mjs
