Optional custom tank sprites folder
====================================
Currently, TKP games renders crisp layered procedural vector/canvas graphics
for all 5 upgradeable tanks (with animated rotating wheels, hull bounce,
turret recoil, and commander animations):

  tank1.png - Recruit Scout
  tank2.png - Forest Raider
  tank3.png - Ironclad Blaster
  tank4.png - Rocket Vanguard
  tank5.png - Supreme Juggernaut

To swap in custom transparent PNG images later:
1. Place tank1.png through tank5.png in this folder.
2. Set `USE_CUSTOM_TANK_SPRITES = true` in src/utils/tankRenderer.js.
   (Optional body/turret sprite fallback keeps wheel & recoil animation smooth.)
