# Bengaluru Flood Observatory

An interactive, Bengaluru-inspired urban digital twin for visualizing a conceptual flood-monitoring mesh network. Explore a procedurally generated city with terrain, roads, vegetation, and five interconnected lakes, then start a monsoon event to watch rainfall, flood spread, mesh failover, and downstream alert delivery.

> The lake cascade is a conceptual visualization inspired by Bengaluru. It is not an exact geographic reconstruction and does not represent actual lake locations.

## Requirements

- Node.js 20.19+ or 22.12+
- npm (included with Node.js)

## Run locally

```bash
git clone https://github.com/<your-account>/bengaluru-flood-observatory.git
cd bengaluru-flood-observatory
npm install
npm run dev
```

Open the local URL printed by Vite (usually <http://localhost:5173/>).

## Use the observatory

- **Explore the city:** drag to orbit, scroll to zoom, and right-drag to pan. Use the on-screen zoom and reset controls as alternatives.
- **Start rainfall:** select the rainfall control to start or stop the monsoon. Rainfall and flood spread animate in the scene.
- **Watch the mesh recover:** as flood spread builds, a Route A relay automatically goes offline and traffic fails over to Route B. The network trigger is simulated internally; no threshold setting is exposed in the interface.
- **Inspect routes:** open **Route Status** to see available paths and use the relay controls to manually shut down or restore relays. Route B appears as the active failover path after Route A fails.
- **Check alert delivery:** open the separate **Booth Panel** for delivery status and alerts. If relays on both routes fail, it reports that the upstream alert could not reach the gateway.
- **Interact with nodes:** select a glowing relay in the 3D scene to simulate an individual node failure or recovery.

Green links and moving packets depict wireless communication. Blue lakes, channels, and flow indicators depict physical water. These are separate systems.

## Development commands

```bash
npm run dev        # Start the Vite development server
npm run typecheck  # Check TypeScript types
npm run lint       # Run ESLint
npm run build      # Create a production build in dist/
npm run preview    # Preview the production build locally
```

## Project structure

- `src/App.tsx` — observatory UI, rainfall state, route failover, booth alerts, and camera controls.
- `src/components/CityScene.tsx` — procedural terrain, buildings, roads, vegetation, lakes, waterways, mesh nodes, and rain/flood effects.
- `src/App.css` and `src/index.css` — interface styling and global styles.
- `src/main.tsx` — React application entry point.

The scene uses shared geometry and instanced meshes for repeated city objects. The project is frontend-only: it does not include a backend, database, or connection to an external mesh simulation.
