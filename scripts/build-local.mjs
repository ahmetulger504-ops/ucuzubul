// Use the full Vite application pipeline (client, SSR and Nitro) for local Node.
process.env.UCUZUBUL_NODE_BUILD = "1";
const { createBuilder } = await import("vite");
const builder = await createBuilder({});
await builder.buildApp();
