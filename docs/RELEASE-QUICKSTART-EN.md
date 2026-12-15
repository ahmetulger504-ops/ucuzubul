# UcuzuBul RC2 quickstart

## Try the keyless demo

Open the [public static demo](https://ahmetulger504-ops.github.io/ucuzubul/).
It starts empty and does not look up or invent marketplace offers. Enter a
listing title, HTTPS link, currency, observed price and optional description.
You can select several entries to compare, favorite them and add another
observed price to update the chart. Records stay in that browser profile;
clearing site data deletes them. There is no automatic shipping, stock or
cross-currency verification.

To run an extracted demo ZIP:

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Open http://127.0.0.1:8080. Run the command in the directory containing
`index.html` and `assets/`. This is a static demo, not the full API. It does
not use Ollama, an account or an API key.

## Run the full app locally

Use Node.js 22 and optionally Python 3.12 for the SDK.

```sh
npm ci --legacy-peer-deps --ignore-scripts --no-audit --no-fund
npm run build:packages
npm run dev -- --host 127.0.0.1
```

Open the local URL printed in the terminal, then **Shopping workspace**.
To build your own keyless ZIP, use `npm run build:demo`: the files are in
`dist/demo`.

With an already installed local Gemma 4:12B model, start Ollama on
`127.0.0.1:11434` with cloud mode disabled and enable
`UCUZUBUL_LOCAL_LISTING_AI=1` before starting the development server.
AI-assisted comparison sends titles and notes to the local tool only
and reports evidence from those fields; it does not verify seller claims.
No retailer development key is required for the manual workspace.

[Turkish instructions](FIRST-USE.md) · [RC2 release notes](RELEASE-RC2.md) ·
[Source and authorization limits](RETAIL-SOURCES.md)
