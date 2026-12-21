# Aetherfront

![A blue squad crosses a wooden bridge toward a village beside the waterfall in Mistfall Reach](screenshots/mistfall-reach.webp)

Aetherfront is loosely inspired by [Z](https://store.steampowered.com/app/275530/Z/), a real-time strategy game from the ’90s. I wanted to see what that frantic race for territory would feel like in 3D, right in the browser.

Things got a little out of hand. The robots became knights and mages, the maps became procedurally generated, and somehow I ended up teaching villagers to put out fires.

## How it works

TypeScript handles the game logic. Three.js renders the world, React handles menus and controls, and GLSL shaders blend terrain textures.

The game builds characters, siege engines, buildings and scenery from simple 3D shapes. Sine waves drive walking and breathing, while timed joint rotations animate attacks and work.

The [map generator](src/game/generateRealm.ts) uses a random seed and the diamond-square algorithm to create hills and valleys.

Rivers and roads use [Dijkstra’s algorithm](src/game/realmRoutes.ts). Rivers favor downhill paths. Roads favor existing bridges over new crossings.

[Village layouts](src/game/villages.ts) score higher when lanes connect to roads and houses face the lanes.

## Run locally

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal. Click a squad to select it, then right-click to move or attack.

## Credits

Rob Tuytel made the [forest floor](https://polyhaven.com/a/forrest_ground_01) and [mossy rock](https://polyhaven.com/a/mossy_rock) textures for Poly Haven. The [water ripples](https://godotlearning.com/shaders/stylized-water) come from GodotLearning.

The [terrain generator](src/game/vendor/diamondSquare.js) and [waterfall shader](src/game/vendor/waterThreads.glsl) use code adapted from Isaac Sukin’s [THREE.Terrain](https://github.com/IceCreamYou/THREE.Terrain) and Techartist’s [Water World](https://github.com/iamtechartist/water-world).
