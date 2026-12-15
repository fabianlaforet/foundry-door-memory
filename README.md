# Door Memory

Door Memory is a system-agnostic Foundry Virtual Tabletop V14 module that keeps previously discovered doors visible outside the players' line of sight. It displays non-interactive memory markers for known doors and preserves their last observed state without revealing secret doors or unseen changes.

**Version:** 1.0.0  
**Foundry compatibility:** V14 (designed for the V14 API; live testing pending)  
**Language:** English  
**Dependencies:** None

## Features

| Situation | What players see |
| --- | --- |
| A normal door has never been observed | No marker |
| A door is currently visible | Foundry's native, interactive door control |
| A known door is outside the current field of vision | A dimmed, non-interactive memory marker |
| A door changes its state outside the field of vision | Its last observed state remains unchanged |
| A secret door | No memory marker |
| The player returns to the scene or reconnects | Previously saved markers |
| Fog of War is reset | The scene's door memory is cleared |

Door memory is stored separately for each user account, scene, and V14 level. It does not change walls, lighting, vision, or Foundry's normal door interactions.

## Installation

### Install from GitHub

Once the module has been published as a GitHub release containing its manifest and ZIP archive:

1. Open Foundry's Setup screen.
2. Select **Add-on Modules > Install Module**.
3. Paste the release's manifest URL into **Manifest URL** and click **Install**.
4. Launch your world and enable **Door Memory** under **Manage Modules**.

For a release to be installable, its manifest must have public `manifest` and `download` URLs. The release must contain both the standalone manifest and the module ZIP. Replace `YOUR-USERNAME` in the manifest URLs with your GitHub account or organization name (and adjust the repository slug if necessary), both in the standalone file and in the copy inside the ZIP, before publishing. Use release tag `v1.0.0` and name the uploaded assets `module.json` and `door-memory.zip`. Foundry does not need the module to be listed in its official package directory.

### Install manually

1. Stop Foundry VTT.
2. Extract the module ZIP into your user data directory under `Data/modules/`.
3. Ensure the manifest is located at `Data/modules/door-memory/module.json`, with no additional nested directory.
4. Start Foundry and enable **Door Memory** under **Manage Modules** in your world.

If you only have game master permissions within a world, ask the instance administrator to install the module from Setup.

## Usage

No scene configuration or manual marking is required. Play as normal with token vision enabled. When a player can see a normal door control, the module records its position and state. Once it leaves the player's field of vision, a neutral gray memory marker appears in its last observed position.

The marker is only informational. It cannot be clicked to open or close doors. When the door becomes visible again, Foundry's original door control is used.

Locked doors are represented as closed in the memory display; the marker does not disclose whether a door is locked.

## Module settings

Open **Settings > Configure Settings > Module Settings > Door Memory**.

| Setting | Scope | Default | Description |
| --- | --- | --- | --- |
| Show remembered doors | User | Enabled | Toggles marker visibility; direct observations are still recorded when the display is off. |
| Remembered door opacity | User | 70% | Adjusts the opacity of remembered-door markers. |
| Import from explored fog (optional) | World (GM) | Disabled | Estimates previously discovered normal door locations from existing Fog of War, once per level and fog generation. |

### Existing Fog of War

By default, the module records doors only when they are actually seen after installation. To approximate locations your players discovered before installation, the GM can enable **Import from explored fog (optional)** and have players revisit the scene.

The import checks whether the midpoint of a normal door lies in the explored Fog of War. The door state is marked as unknown (a question mark) until the player sees the real door. Because the fog texture does not record door-control visibility, the import can sometimes include a door that was never directly seen or miss a door along a fog boundary. Leave this option disabled if strict discovery tracking is important.

## Limitations

- Discovery is per user; markers are not automatically shared across the party.
- Simultaneous sessions using the same account do not merge parallel changes.
- A door that is deleted or reclassified as secret is removed from memory. The remembered position of a normal door that moves is updated only when it is seen again.
- The module clears scene memories when Foundry changes the scene's fog-reset timestamp. Doors that remain directly visible can immediately be remembered again.
- Other modules that alter door or token visibility may affect behavior. Avoid the optional Fog of War import when using modules that selectively hide normal doors from certain players.
- V14 is the intended target. JavaScript syntax and automated tests using mocked Foundry V14 objects have been checked, but this release has **not** been tested inside a live Foundry V14 instance. Verify it in a test world before using it in a campaign.

## Testing

The module includes automated tests. With Node.js 20 or later installed, run the following command from the module directory:

```sh
node --test tests/door-memory.test.mjs
```

For a practical Foundry test:

1. Create a test scene with token vision, fog exploration, and a player-controlled token.
2. Add two normal doors and one secret door. Start with one normal door outside the player's field of vision.
3. Sign in as a player in a separate browser session.
4. Approach a visible normal door and verify that the native door control appears.
5. Move around a corner so the door leaves the field of vision. Verify that a gray, non-interactive marker remains.
6. As the GM, change the door state while it is out of sight. The marker should retain the previously observed state.
7. Return to the door and verify that the native control shows its actual state.
8. Reload the player session and verify that the marker is retained.
9. Reset Fog of War as the GM. Out-of-sight memory markers should be cleared.
10. Verify that undiscovered and secret doors do not appear prematurely.

## Technical details

Door Memory listens to documented Foundry V14 canvas visibility hooks and consults the native door control's visibility. It draws its own non-interactive PIXI overlay in the controls layer, leaving native door behavior unchanged. Memory is saved using Foundry's user-scoped settings.

It uses no external services and does not transmit data to any third-party endpoints.

### API references

- [DoorControl](https://foundryvtt.com/api/v14/classes/foundry.canvas.containers.DoorControl.html)
- [WallsLayer](https://foundryvtt.com/api/v14/classes/foundry.canvas.layers.WallsLayer.html)
- [ControlsLayer](https://foundryvtt.com/api/v14/classes/foundry.canvas.layers.ControlsLayer.html)
- [visibilityRefresh](https://foundryvtt.com/api/v14/functions/hookEvents.visibilityRefresh.html)
- [FogManager](https://foundryvtt.com/api/v14/classes/foundry.canvas.perception.FogManager.html)
