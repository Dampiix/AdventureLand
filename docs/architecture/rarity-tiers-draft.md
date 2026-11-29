# Raritätsstufen - Entwurf (2026-11-29)

Status: **Entwurf, erste Durchsicht 2026-11-29** (alle Fragen entschieden), **im Code seit v1.240.34** (config.gearPlan.rarity).

Die Stufe gibt dem Bot einen Rahmen: **ob** und **ab welcher Stufe** ein Primling erlaubt ist und **welche Scrolls** höchstens. Innerhalb des Rahmens entscheidet der Bot wie heute selbst (Kopienwert, Schwelle, Warteschlange). Ein Gegenstand ohne Stufe bekommt keinen Primling.

## Die Stufen

| Stufe | Primlings (Upgrade / Compound) | Scrolls höchstens | Strategie |
|---|---|---|---|
| **gewöhnlich** | nie | nur die normale Scroll der Stufe (High statt der einfachen; nie höher) | günstig, viele Kopien (Brute Force) |
| **farmbar** | ab +6 → +7 / ab +2 → +3 (Stat-Schmuck: erst +3 → +4) | bis Rare | nach Kopienwert wie heute |
| **selten** | ab +4 → +5 / ab +1 → +2 | bis Legendary | eher teuer, wenige Kopien |
| **einzigartig** | nie automatisch | - | kein automatisches Upgrade/Compound, nur von Hand |

Automatische Aufräum-Compounds nehmen unabhängig von der Stufe nie einen Primling (seit v1.240.33).

## gewöhnlich (26)

| Gegenstand | Genutzt bis | Quelle | Vorschlag | Grund |
|---|---|---|---|---|
| Blade (`blade`) | +8 (upgrade) | Shop | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Bow (`bow`) | +8 (upgrade) | Shop | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Cape (`cape`) | +0 (upgrade) | Tabelle: leather 93.0% | gewöhnlich | aus Leder (93 %) |
| Coat (`coat`) | +9 (upgrade) | Shop; Tabelle: thrash 16.7% | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Rugged Coat (`coat1`) | +8 (upgrade) | Tabelle: f1 15.1% | gewöhnlich | Rugged: Armor Boxes, bei Ponty zu haben |
| Gloves (`gloves`) | +8 (upgrade) | Shop; Tabelle: thrash 16.7% | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Rugged Gloves (`gloves1`) | +8 (upgrade) | Tabelle: f1 23.8% | gewöhnlich | Rugged: Armor Boxes, bei Ponty zu haben |
| Helmet (`helmet`) | +8 (upgrade) | Shop; Tabelle: thrash 16.7% | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Rugged Helmet (`helmet1`) | +8 (upgrade) | Tabelle: f1 23.8% | gewöhnlich | Rugged: Armor Boxes (22,7 %), bei Ponty zu haben |
| Knife Belt (`knifebelt`) | +0 (-) | Craft: 1xdexbelt+2 + 30xspidersilk + 8xvoidthread + 20xbwing + 12xpoison | gewöhnlich | einmal gecraftet, nicht aufwertbar - die Stufe spielt keine Rolle |
| Mace (`mace`) | +8 (upgrade) | Shop | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Orb of Beginnings (`orbg`) | +1 (compound) | Craft: 1xascale + 1xpleather + 1xcscale + 1xbfur | gewöhnlich | gecraftet aus häufigem Material |
| Pants (`pants`) | +8 (upgrade) | Shop; Tabelle: thrash 16.7% | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Rugged Pants (`pants1`) | +8 (upgrade) | Tabelle: f1 21.6% | gewöhnlich | Rugged: Armor Boxes, bei Ponty zu haben |
| Poucher (`pouchbow`) | +7 (upgrade) | Craft: 1xbow + 1xsmoke | gewöhnlich | Bogen + Pouch of Poof |
| Quiver (`quiver`) | +8 (upgrade) | Craft: 1xascale + 200xbeewings; Drop: xscorpion 0.24%, gscorpion 0.20%, scorpion 1:1667 | gewöhnlich | gecraftet (Bienenflügel) oder Skorpion-Drop |
| Shoes (`shoes`) | +8 (upgrade) | Shop; Tabelle: thrash 16.7% | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Rugged Shoes (`shoes1`) | +8 (upgrade) | Tabelle: f1 15.1% | gewöhnlich | Rugged: Armor Boxes, bei Ponty zu haben |
| Staff (`staff`) | +8 (upgrade) | Shop | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Stinger (`stinger`) | +7 (upgrade) | Craft: 12xfeather0; Drop: bee 1:6000 | gewöhnlich | gecraftet aus 12 Magical Feathers |
| Wanderer's Attire (`wattire`) | +8 (upgrade) | Craft: 100xgslime + 200xcrabclaw | gewöhnlich | Wanderer's: aus Schleim/Krabbenscheren gecraftet |
| Wanderer's Breeches (`wbreeches`) | +8 (upgrade) | Craft: 10xcrabclaw + 100xspores | gewöhnlich | Wanderer's: gecraftet |
| Wanderer's Cap (`wcap`) | +8 (upgrade) | Craft: 50xbeewings + 3xgslime | gewöhnlich | Wanderer's: aus Bienenflügeln/Krabbenscheren gecraftet |
| Wanderer's Gloves (`wgloves`) | +8 (upgrade) | Craft: 60xbeewings + 20xspores | gewöhnlich | Wanderer's: gecraftet |
| Wooden Shield (`wshield`) | +6 (upgrade) | Shop | gewöhnlich | Shop-Ware, Armor-Box-Teil oder aus häufigen Materialien gecraftet |
| Wanderer's Shoes (`wshoes`) | +8 (upgrade) | Craft: 5xfrogt + 500xbeewings + 100xcrabclaw | gewöhnlich | Wanderer's: gecraftet (viel Material) |

## farmbar (25)

| Gegenstand | Genutzt bis | Quelle | Vorschlag | Grund |
|---|---|---|---|---|
| Clover Stud (`cloverstud`) | +0 (compound) | Craft: 1xvitearring+2 + 1xverdantcore + 40xashleaf + 40xspores + 5xgslime | farmbar | Vit-Earring +2 + Verdant Core + Material |
| Concord Mace (`concordmace`) | +9 (upgrade) | Token: monstertoken 12 | farmbar | 12 Monster Tokens |
| Dagger of the Dead (`daggerofthedead`) | +7 (upgrade) | Craft: 1xmbones + 1xwand; Tabelle: weaponofthedead 16.7% | farmbar | Knochen + Zauberstab |
| Amulet of Dexterity (`dexamulet`) | +4 (compound) | Tabelle: statamulet 33.3%, | farmbar | Stat-Amulett: häufige Tabelle |
| Belt of Dexterity (`dexbelt`) | +4 (compound) | Tabelle: statbelt 33.3%, | farmbar | Stat-Gürtel: häufige Tabelle |
| Earring of Dexterity (`dexearring`) | +4 (compound) | Drop: phoenix* 12.00%, mvampire* 10.00% | farmbar | Phoenix 12 % / Dracul 10 % |
| Ring of Dexterity (`dexring`) | +4 (compound) | Tabelle: statring 25.0%, | farmbar | Stat-Ring: häufige Tabelle |
| Ember Seal (`emberseal`) | +2 (compound) | Craft: 1xstrring+2 + 1xembercore + 6xessenceoffire | farmbar | STR-Ring +2 + Ember Core + 6 Essence of Fire |
| Fiery Gloves (`fierygloves`) | +8 (upgrade) | Craft: 1xgloves + 20xfeather0 + 2xessenceoffire | farmbar | Handschuhe + 20 Feathers + 2 Essence of Fire |
| Glacier Seal (`glacierseal`) | +2 (compound) | Craft: 1xintring+2 + 1xfrostcore + 6xessenceoffrost | farmbar | INT-Ring +2 + Frost Core + 6 Essence of Frost |
| Hunting Bow (`hbow`) | +7 (upgrade) | Craft: 40xdstones + 2xpleather + 1xfeather0; Drop: porcupine 1:5000 | farmbar | gecraftet (40 Dragon Stones ...) oder Porcupine 1:5000 |
| Amulet of Intelligence (`intamulet`) | +4 (compound) | Tabelle: statamulet 33.3%, | farmbar | Stat-Amulett: häufige Tabelle |
| Belt of Intelligence (`intbelt`) | +4 (compound) | Tabelle: statbelt 33.3%, | farmbar | Stat-Gürtel: häufige Tabelle |
| Earring of Intelligence (`intearring`) | +4 (compound) | Drop: phoenix* 12.00%, mvampire* 10.00% | farmbar | Phoenix 12 % / Dracul 10 % |
| Ring of Intelligence (`intring`) | +4 (compound) | Tabelle: statring 25.0%, | farmbar | Stat-Ring: häufige Tabelle |
| Mace of the Dead (`maceofthedead`) | +9 (upgrade) | Craft: 1xmbones + 1xwbasher; Tabelle: weaponofthedead 16.7% | farmbar | Knochen + Basher |
| Hat of the Hunter Mage (`mmhat`) | +8 (upgrade) | Token: monstertoken 7 | farmbar | 7 Monster Tokens (169 da) |
| Staff of the Dead (`staffofthedead`) | +7 (upgrade) | Craft: 1xmbones + 1xstaff; Tabelle: weaponofthedead 16.7% | farmbar | Knochen + Stab |
| Amulet of Strength (`stramulet`) | +4 (compound) | Tabelle: statamulet 33.3%, | farmbar | Stat-Amulett: häufige Tabelle |
| Belt of Strength (`strbelt`) | +4 (compound) | Tabelle: statbelt 33.3%, | farmbar | Stat-Gürtel: häufige Tabelle |
| Earring of Strength (`strearring`) | +4 (compound) | Drop: phoenix* 12.00%, mvampire* 10.00% | farmbar | Phoenix 12 % / Dracul 10 % - reichlich, aber nur von Bossen |
| Ring of Strength (`strring`) | +4 (compound) | Tabelle: statring 25.0%, | farmbar | Stat-Ring: aus der häufigen Ring-Tabelle |
| Sword of the Dead (`swordofthedead`) | +7 (upgrade) | Craft: 1xmbones + 1xsword; Tabelle: weaponofthedead 16.7% | farmbar | Knochen (Graveyard) + Schwert |
| Book of Knowledge (`wbook0`) | +4 (compound) | Drop: bat 0.40%; Tabelle: m2 9.1% | farmbar | Bats 0,4 % |
| Winged Boots (`wingedboots`) | +7 (upgrade) | Craft: 1xshoes + 20xfeather0 | farmbar | Schuhe + 20 Magical Feathers |

## selten (27)

| Gegenstand | Genutzt bis | Quelle | Vorschlag | Grund |
|---|---|---|---|---|
| Alloy Quiver (`alloyquiver`) | +0 (upgrade) | Drop: targetron 1:4000 | selten | Targetron 1:4000 |
| Counterweight (`cave_counterweight`) | +7 (upgrade) | Craft: 8xcave_amber + 1xwshield + 1xdstones; Tabelle: cave_rescue 3.0%, cave_boss 12.0%, cave_finish 15.0% | selten | 8 Cave Amber + Holzschild + Dragon Stones |
| Loaded Die (`cave_loaded_die`) | +3 (compound) | Craft: 10xcave_amber + 8xseashell + 2xreefglass; Tabelle: cave_finish 5.0% | selten | Cave Amber (manuelle Cave) + Muscheln/Riffglas |
| Crossbow (`crossbow`) | +7 (upgrade) | Tabelle: weaponbox 2.0% | selten | Weapon Box 2 % |
| Cybernetic Implants (`cyber`) | +8 (upgrade) | Drop: a4* 0.50%, a6* 0.50% | selten | Orlok/Marceline (Crypt) 0,5 % |
| Fiery Blade (`fireblade`) | +8 (upgrade) | Craft: 1xblade + 1xessenceoffire; Drop: phoenix* 4.00%, dknight2 1:1250; Tabelle: weaponbox 10.1% | selten | Phoenix 4 % (Boss) bzw. Essence of Fire |
| Fire Bow (`firebow`) | +8 (upgrade) | Craft: 1xbow + 1xessenceoffire; Drop: phoenix* 4.00%; Tabelle: weaponbox 8.0% | selten | Phoenix 4 % bzw. Essence of Fire |
| Fiery Staff (`firestaff`) | +8 (upgrade) | Craft: 1xstaff + 1xessenceoffire; Drop: mvampire* 5.00%, fvampire* 4.00%, phoenix* 4.00%; Tabelle: weaponbox 8.0% | selten | Phoenix/Dracul 4-5 % (Bosse) bzw. Essence of Fire |
| Lolipop Mace (`glolipop`) | +8 (upgrade) | Drop: greenjr* 100.00% | selten | nur Green Jr. (Respawn 14,4 h) |
| Lunar Mace (`lmace`) | +0 (upgrade) | Drop: dragold* 20.00%; Tabelle: greenenvelope 0.013% | selten | Dragold 20 % (Boss) |
| Dracul's Attire (`mcape`) | +8 (upgrade) | Drop: mvampire* 3.00%, fvampire* 1.00% | selten | Dracul 3 % / Ms. Dracul 1 % |
| Moonshard Earring (`moonshardearring`) | +2 (compound) | Craft: 1xintearring+2 + 8xvoidthread + 40xbwing + 4xessenceofether | selten | INT-Earring +2 + 40 Bat Wings + 4 Ethereal Essence |
| Shield M (`mshield`) | +7 (upgrade) | Token: funtoken 10; Tabelle: mistletoe 0.327% | selten | 10 Fun Tokens (nur aus Events) |
| Lolipop Mace (`ololipop`) | +8 (upgrade) | Drop: jr* 100.00% | selten | nur Jr. (Respawn 7,2 h) |
| Orb of Dexterity (`orbofdex`) | +3 (compound) | Drop: fireroamer 1:1442 | selten | Fire Spirit 1:1442 - 27 Kopien bis +3 |
| Orb of Intelligence (`orbofint`) | +3 (compound) | Drop: pppompom 0.10% | selten | Pom Pom 0,1 % - bis +3 braucht es 27 Kopien |
| Orb of Strength (`orbofstr`) | +3 (compound) | Drop: fireroamer 1:1442 | selten | Fire Spirit 1:1442 - 27 Kopien bis +3 |
| Rabbit's Foot (`rabbitsfoot`) | +0 (compound) | Token: funtoken 120; Tabelle: basketofeggs 0.017% | selten | 120 Fun Tokens (nur aus Events) |
| Scribe Orb (`scribeorb`) | +3 (compound) | Craft: 1xwbook0+3 + 12xvoidthread + 50xbwing + 4xessenceofether | selten | Buch +3 + 50 Bat Wings + 4 Ethereal Essence |
| Spark Staff (`sparkstaff`) | +0 (upgrade) | Drop: sparkbot 1:8000 | selten | Spark Bot 1:8000 |
| Sucker Punch (`suckerpunch`) | +2 (compound) | Drop: crabxx* 1:2500, crabx 1:2500000, crab 1:5000000 | selten | Giga Crab 1:2500 |
| Agile Quiver (`t2quiver`) | +7 (upgrade) | Tabelle: lostearring2 20.0% | selten | Lost Earring 20 % |
| Thundergrips (`thundergrips`) | +8 (upgrade) | Craft: 1xmrngloves+6 + 80xstormfeather + 12xessenceofether | selten | Handschuhe +6 + 80 Storm Feathers + 12 Ethereal Essence |
| Spike's Attire (`vattire`) | +8 (upgrade) | Drop: a1* 10.00% | selten | Spike (Crypt) 10 % |
| Vampiric Dagger (`vdagger`) | +0 (upgrade) | Drop: a2* 1.00% | selten | Bill (Crypt) 1 % |
| Vampiric Hammer (`vhammer`) | +0 (upgrade) | Drop: a3* 1.00% | selten | Lestat (Crypt) 1 % |
| Wind Belt (`windbelt`) | +2 (compound) | Craft: 1xdexbelt+2 + 40xstormfeather + 4xessenceofether | selten | DEX-Gürtel +2 + 40 Storm Feathers + 4 Ethereal Essence |

## einzigartig (6)

| Gegenstand | Genutzt bis | Quelle | Vorschlag | Grund |
|---|---|---|---|---|
| Exoskeletal Arm (`exoarm`) | +0 (compound) | Token: funtoken 999; Tabelle: xbox 2.9% | einzigartig | 999 Fun Tokens |
| Pants of the Fallen Master (`fallen`) | +7 (upgrade) | - | einzigartig | nur Glitches |
| Band of Fury (`fury`) | +8 (upgrade) | Tabelle: gemfragment 0.000% | einzigartig | nur Glitches / Armor Box 0,005 % |
| Blaster (`gstaff`) | +3 (upgrade) | Craft: 1xstaff+8 + 1xessenceofgreed | einzigartig | Stab +8 + Essence of Greed (praktisch nicht zu bekommen) |
| Laughing Grimoire (`laughingbook`) | +0 (compound) | Craft: 50xwitchparcel + 1xgoldingot + 1xectoplasm; Tabelle: witchparcel 0.004% | einzigartig | 50 Witch Parcels (Cipher-Event) |
| Star Killer's Pants (`starkillers`) | +8 (upgrade) | Drop: xmagex* 0.20%; Tabelle: xbox 3.5% | einzigartig | Dark Mage 0,2 % bzw. Armor Box 0,005 % |

## Entschieden (2026-11-29)

1. **Stat-Schmuck** (Ringe, Amulette, Gürtel): farmbar, Primlings erst beim letzten Schritt +3 → +4.
2. **Earrings**: farmbar, obwohl sie nur von Bossen kommen (sie fallen dort sehr häufig).
3. **Rugged-Teile**: gewöhnlich - es gibt sie bei Ponty.
4. **Shield M und Rabbit's Foot**: selten (knappe Fun Tokens).
5. **Mindest-Kopienwert für "selten"**: keine automatische Untergrenze; wo nötig, gezielt pro Gegenstand in der Config.
6. **Band of Fury, Star Killer's Pants, Pants of the Fallen Master**: einzigartig.
