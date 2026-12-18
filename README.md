# Aetherfront

I was thinking about [Z](https://store.steampowered.com/app/275530/Z/), an old strategy game from the ’90s, and wondered what that scramble for territory would look and feel like in 3D. That was about as far as the plan went.

I started out generating random terrain and playing around with textures. Then I wondered how much else I could leave up to chance. If the river takes a different path every time, where should the villages go? And where would you build a bridge to get from one to the other?

Somewhere along the way I got a little carried away with the medieval side of things. Now there are knights and mages fighting over those bridges, and the villagers are busy putting out fires.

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
