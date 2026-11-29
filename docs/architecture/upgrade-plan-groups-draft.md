# Upgrade-Plan nach Gruppen - Entwurf (2026-11-29)

Status: **im Code seit v1.240.35** (`config.gearPlan.upgradePlan`, vom Spieler am 2026-11-29 abgenommen). Startwerte aus dem Simulator (`scripts/sim-tiers-relative.cjs`, exakte Erwartungswerte, Server-Formeln), abgestimmt pro Gruppe gegen die berechnete Strategie mit den Live-Werten vom 2026-11-29.

Jede Zeile sagt für ihre Gegenstände, **relativ zur normalen Scroll** der jeweiligen Stufe (die das Spiel über die Grade-Stufen festlegt):

- **+1 ab**: ab dieser Stufe eine Scroll über der normalen (z. B. High statt der einfachen)
- **+2 ab**: ab dieser Stufe zwei über der normalen
- **Primling ab**: ab dieser Stufe ein Primling (nur wenn einer da ist, sonst ohne)

Die Raritätsstufe bleibt der Rahmen (höchste Scroll, frühester Primling). Gegenstände ohne Zeile nehmen den Standard ihrer Stufe. **Abweichung** = wie viel teurer der Gruppenplan für diesen Gegenstand ist als die berechnete Strategie (nach deren eigener Rechnung, also nur so gut wie ihre Eingabewerte). Kopienwert +0 = was der Bot heute für eine Kopie ansetzt (Gold / Farmstunden).

## Zum Prüfen (die Simulator-Werte sind hier fraglich)

1. **Drop-Zeit "nie"** bei Stat-Earrings (STR/INT), Fiery Gloves, Hunter-Mage-Hut, Dracul's Attire, Spike's Attire, Shield M, Orb of Strength/Dexterity: Der Bot setzt für eine Kopie nur den Wiederverkaufswert und 0 h an. Die Startwerte dieser Gruppen sind deshalb eher zu billig gedacht. Earrings fallen zum Beispiel beim Phoenix mit 12 %, die Boss-Route dafür war beim Abruf noch nicht angekommen.
2. **Mace of the Dead +9:** Beide Varianten brauchen rund 1.340 Kopien und **391 Primlings** für ein Stück (+8 -> +9 hat eine sehr kleine Chance). Vorschlag: Ziel auf +8 senken oder Primlings dort verbieten.
3. **Spike's Attire und Cybernetic Implants +8:** Die berechnete Strategie würde 32 bzw. 78 Primlings nehmen. Der Gruppenplan nimmt keine. Primlings sind knapp (6 im Bestand, ~1,8 pro Tag) - die 33M pro Primling im Simulator bilden das nicht ab.
4. **Loaded Die:** Ersatzzeit 102 s pro Kopie ist sicher falsch (Cave Amber gibt es nur aus der manuellen Cave).
5. **Gruppen mit großer Abweichung** (Feder-Crafts, Ether-Crafts, Orbs, Boss-/Crypt-Rüstung, Stat-Earrings): dort steht in den Einzelheiten pro Gegenstand, was eine eigene Zeile wäre. Ob sich das lohnt, ist deine Entscheidung - oft liegt es an den fraglichen Werten oben.

## Die Gruppen

| Gruppe | Stufe | +1 ab | +2 ab | Primling ab | Abweichung (Schnitt) |
|---|---|---|---|---|---|
| Shop-Waffen | gewöhnlich | – | – | – | +0.0 % |
| Shop-Rüstung | gewöhnlich | – | – | – | +0.0 % |
| Rugged | gewöhnlich | – | – | – | +0.0 % |
| Wanderer's | gewöhnlich | +1 | – | – | +0.0 % |
| Ranger/Rogue-Crafts | gewöhnlich | +3 | – | – | +11.2 % |
| Stat-Ringe | farmbar | +0 | +3 | +3 | +0.0 % |
| Stat-Amulette | farmbar | +1 | +3 | +3 | +0.0 % |
| Stat-Gürtel | farmbar | +0 | +2 | +3 | +0.0 % |
| Stat-Earrings | farmbar | +2 | – | – | +16.3 % |
| Buch | farmbar | +1 | – | +3 | +0.0 % |
| Seals | farmbar | +0 | +1 | – | +0.0 % |
| Feder-Crafts | farmbar | +6 | – | – | +28.9 % |
| Dead-Waffen | farmbar | +1 | – | +6 | +0.9 % |
| Token-Waffen | farmbar | – | – | +8 | +0.0 % |
| Feuerwaffen | selten | +5 (bis v1.240.37: +4) | – | +7, wartet auf einen (v1.240.39) | +6.2 % (bei +4) |
| Lolipops | selten | +1 | – | +7 | +4.1 % |
| Boss-/Crypt-Rüstung | selten | – | – | – | +21.3 % |
| Ether-Crafts | selten | +1 | – | +2 | +26.6 % |
| Cave | selten | – | – | +2 | +0.0 % |
| Shield M (Fun Tokens) | selten | – | – | – | +0.0 % |
| Rabbit's Foot (Fun Tokens) | selten | – | – | – | nur +0, kein Upgrade |
| Orbs | selten | +1 | – | – | +30.3 % |
| Seltene Funde | selten | – | – | – | +0.0 % |

## Einzelheiten

### Shop-Waffen (gewöhnlich, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Blade (`blade`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Bow (`bow`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Mace (`mace`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Staff (`staff`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |

### Shop-Rüstung (gewöhnlich, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Helmet (`helmet`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Coat (`coat`) | +9 | 0.0M / 0.0 h | 2435.6 / 16.8M / 0.0 | 2435.6 / 16.8M / 0.0 | +0.0 % |  |
| Pants (`pants`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Gloves (`gloves`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Shoes (`shoes`) | +8 | 0.0M / 0.0 h | 170.5 / 1.1M / 0.0 | 170.5 / 1.1M / 0.0 | +0.0 % |  |
| Wooden Shield (`wshield`) | +6 | 0.0M / 0.0 h | 6.4 / 0.0M / 0.0 | 6.4 / 0.0M / 0.0 | +0.0 % |  |

### Rugged (gewöhnlich, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Rugged Helmet (`helmet1`) | +8 | 0.1M / 1.7 h | 217.8 / 55.0M / 0.0 | 217.8 / 55.0M / 0.0 | +0.0 % |  |
| Rugged Coat (`coat1`) | +8 | 0.1M / 2.6 h | 217.8 / 55.0M / 0.0 | 217.8 / 55.0M / 0.0 | +0.0 % |  |
| Rugged Pants (`pants1`) | +8 | 0.2M / 1.8 h | 217.8 / 55.0M / 0.0 | 217.8 / 55.0M / 0.0 | +0.0 % |  |
| Rugged Gloves (`gloves1`) | +8 | 0.1M / 1.7 h | 217.8 / 55.0M / 0.0 | 217.8 / 55.0M / 0.0 | +0.0 % |  |
| Rugged Shoes (`shoes1`) | +8 | 0.4M / 2.6 h | 217.8 / 55.0M / 0.0 | 217.8 / 55.0M / 0.0 | +0.0 % |  |

### Wanderer's (gewöhnlich, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Wanderer's Cap (`wcap`) | +8 | 4.2M / 2.1 h | 70.7 / 13.8M / 0.0 | 70.7 / 13.8M / 0.0 | +0.0 % |  |
| Wanderer's Attire (`wattire`) | +8 | 178.1M / 77.2 h | 70.7 / 13.8M / 0.0 | 70.7 / 13.8M / 0.0 | +0.0 % |  |
| Wanderer's Breeches (`wbreeches`) | +8 | 9.9M / 4.1 h | 70.7 / 13.8M / 0.0 | 70.7 / 13.8M / 0.0 | +0.0 % |  |
| Wanderer's Gloves (`wgloves`) | +8 | 3.8M / 1.9 h | 70.7 / 13.8M / 0.0 | 70.7 / 13.8M / 0.0 | +0.0 % |  |
| Wanderer's Shoes (`wshoes`) | +8 | 137.5M / 64.2 h | 70.7 / 13.8M / 0.0 | 70.7 / 13.8M / 0.0 | +0.0 % |  |

### Ranger/Rogue-Crafts (gewöhnlich, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Quiver (`quiver`) | +8 | 11.4M / 5.7 h | 170.5 / 25.7M / 0.0 | 158.7 / 38.1M / 0.0 | +7.0 % |  |
| Stinger (`stinger`) | +7 | 2.6M / 1.1 h | 17.3 / 1.8M / 0.0 | 16.1 / 3.1M / 0.0 | +5.7 % |  |
| Poucher (`pouchbow`) | +7 | 0.1M / 0.0 h | 11.4 / 1.2M / 0.0 | 16.8 / 0.5M / 0.0 | +20.8 % | eigene Zeile wäre: +1 ab +5, +2 ab +5, Primling ab +0 |

### Stat-Ringe (farmbar, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Ring of Strength (`strring`) | +4 | 5.4M / 2.3 h | 571.8 / 88.9M / 2.6 | 571.8 / 88.9M / 2.6 | +0.0 % |  |
| Ring of Intelligence (`intring`) | +4 | 5.4M / 2.3 h | 571.8 / 88.9M / 2.6 | 571.8 / 88.9M / 2.6 | +0.0 % |  |
| Ring of Dexterity (`dexring`) | +4 | 5.4M / 2.3 h | 571.8 / 88.9M / 2.6 | 571.8 / 88.9M / 2.6 | +0.0 % |  |

### Stat-Amulette (farmbar, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Amulet of Strength (`stramulet`) | +4 | 2.0M / 1.1 h | 577.6 / 44.3M / 2.6 | 577.6 / 44.3M / 2.6 | +0.0 % |  |
| Amulet of Intelligence (`intamulet`) | +4 | 2.1M / 1.1 h | 577.6 / 44.3M / 2.6 | 577.6 / 44.3M / 2.6 | +0.0 % |  |
| Amulet of Dexterity (`dexamulet`) | +4 | 2.0M / 1.1 h | 577.6 / 44.3M / 2.6 | 577.6 / 44.3M / 2.6 | +0.0 % |  |

### Stat-Gürtel (farmbar, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Belt of Strength (`strbelt`) | +4 | 5.7M / 2.4 h | 571.8 / 245.6M / 2.6 | 571.8 / 245.6M / 2.6 | +0.0 % |  |
| Belt of Intelligence (`intbelt`) | +4 | 5.7M / 2.4 h | 571.8 / 245.6M / 2.6 | 571.8 / 245.6M / 2.6 | +0.0 % |  |
| Belt of Dexterity (`dexbelt`) | +4 | 5.6M / 2.4 h | 571.8 / 245.6M / 2.6 | 571.8 / 245.6M / 2.6 | +0.0 % |  |

### Stat-Earrings (farmbar, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Earring of Strength (`strearring`) | +4 | 0.1M / 0.0 h | 1090.9 / 11.3M / 0.0 | 1090.9 / 11.3M / 0.0 | +0.0 % | Drop-Zeit "nie" |
| Earring of Intelligence (`intearring`) | +4 | 0.1M / 0.0 h | 1090.9 / 11.3M / 0.0 | 1090.9 / 11.3M / 0.0 | +0.0 % | Drop-Zeit "nie" |
| Earring of Dexterity (`dexearring`) | +4 | 0.1M / 0.5 h | 1090.9 / 11.3M / 0.0 | 636.8 / 46.5M / 2.6 | +48.9 % | eigene Zeile wäre: +1 ab +1, +2 ab +3, Primling ab +3 |

### Buch (farmbar, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Book of Knowledge (`wbook0`) | +4 | 0.4M / 0.4 h | 532.3 / 19.6M / 2.4 | 532.3 / 19.6M / 2.4 | +0.0 % |  |

### Seals (farmbar, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Ember Seal (`emberseal`) | +2 | 5.2M / 2.2 h | 10.9 / 12.0M / 0.0 | 10.9 / 12.0M / 0.0 | +0.0 % |  |
| Glacier Seal (`glacierseal`) | +2 | 5.2M / 2.2 h | 10.9 / 12.0M / 0.0 | 10.9 / 12.0M / 0.0 | +0.0 % |  |

### Feder-Crafts (farmbar, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Winged Boots (`wingedboots`) | +7 | 4.5M / 1.8 h | 20.6 / 6.1M / 0.0 | 10.6 / 31.4M / 0.0 | +50.7 % | eigene Zeile wäre: +1 ab +1, +2 ab +4, Primling ab – |
| Fiery Gloves (`fierygloves`) | +8 | 0.4M / 0.0 h | 175.4 / 83.9M / 0.0 | 217.8 / 55.0M / 0.0 | +7.1 % | Drop-Zeit "nie" |

### Dead-Waffen (farmbar, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Sword of the Dead (`swordofthedead`) | +7 | 23.1M / 21.0 h | 19.9 / 143.7M / 3.6 | 19.9 / 143.7M / 3.6 | +0.0 % |  |
| Staff of the Dead (`staffofthedead`) | +7 | 23.3M / 9.7 h | 13.3 / 100.4M / 3.6 | 15.8 / 91.6M / 0.0 | +1.7 % |  |
| Mace of the Dead (`maceofthedead`) | +9 | 23.4M / 9.7 h | 1338.0 / 10119.0M / 391.5 | 1379.4 / 8035.1M / 391.5 | +0.2 % | berechnet: sehr viele Primlings |
| Dagger of the Dead (`daggerofthedead`) | +7 | 23.2M / 9.7 h | 13.3 / 100.4M / 3.6 | 15.8 / 91.6M / 0.0 | +1.7 % |  |

### Token-Waffen (farmbar, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Hat of the Hunter Mage (`mmhat`) | +8 | 0.2M / 0.0 h | 217.8 / 55.0M / 0.0 | 217.8 / 55.0M / 0.0 | +0.0 % | Drop-Zeit "nie" |
| Concord Mace (`concordmace`) | +9 | 1.1M / 0.0 h | 2869.5 / 5742.2M / 13.2 | 2869.5 / 5742.2M / 13.2 | +0.0 % |  |
| Hunting Bow (`hbow`) | +7 | 0.0M / 0.0 h | 25.6 / 0.7M / 0.0 | 25.6 / 0.7M / 0.0 | +0.0 % |  |

### Feuerwaffen (selten, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Fiery Blade (`fireblade`) | +8 | 0.3M / 1.7 h | 66.0 / 149.9M / 4.0 | 66.0 / 149.9M / 4.0 | +0.0 % |  |
| Fiery Staff (`firestaff`) | +8 | 0.6M / 1.2 h | 66.0 / 149.9M / 4.0 | 80.4 / 88.7M / 4.0 | +2.7 % |  |
| Fire Bow (`firebow`) | +8 | 0.5M / 8.3 h | 66.0 / 149.9M / 4.0 | 38.8 / 162.9M / 13.6 | +16.0 % | eigene Zeile wäre: +1 ab +3, +2 ab –, Primling ab +6 |

### Lolipops (selten, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Lolipop Mace (`ololipop`) | +8 | 0.0M / 5.6 h | 37.2 / 7.3M / 3.5 | 37.2 / 7.3M / 3.5 | +0.0 % |  |
| Lolipop Mace (`glolipop`) | +8 | 0.0M / 11.1 h | 37.2 / 7.3M / 3.5 | 24.8 / 4.9M / 11.1 | +8.1 % |  |

### Boss-/Crypt-Rüstung (selten, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Dracul's Attire (`mcape`) | +8 | 1.4M / 0.0 h | 217.8 / 101.4M / 0.0 | 217.8 / 101.4M / 0.0 | +0.0 % | Drop-Zeit "nie" |
| Spike's Attire (`vattire`) | +8 | 14.4M / 0.0 h | 371.1 / 2759.4M / 0.0 | 280.6 / 2087.9M / 31.8 | +12.9 % | berechnet: sehr viele Primlings; Drop-Zeit "nie"; eigene Zeile wäre: +1 ab –, +2 ab –, Primling ab +6 |
| Cybernetic Implants (`cyber`) | +8 | 42.0M / 18.1 h | 371.1 / 2759.4M / 0.0 | 191.1 / 3933.1M / 78.2 | +50.9 % | berechnet: sehr viele Primlings; eigene Zeile wäre: +1 ab +7, +2 ab +7, Primling ab +5 |

### Ether-Crafts (selten, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Moonshard Earring (`moonshardearring`) | +2 | 14.7M / 28.1 h | 12.1 / 0.3M / 0.0 | 9.0 / 9.9M / 1.0 | +27.3 % | eigene Zeile wäre: +1 ab +0, +2 ab +1, Primling ab +0 |
| Scribe Orb (`scribeorb`) | +3 | 0.7M / 0.4 h | 63.4 / 78.5M / 1.6 | 107.1 / 11.7M / 0.0 | +22.7 % | eigene Zeile wäre: +1 ab +2, +2 ab –, Primling ab +2 |
| Wind Belt (`windbelt`) | +2 | 64.7M / 27.7 h | 12.1 / 0.3M / 0.0 | 9.0 / 9.9M / 1.0 | +30.0 % | eigene Zeile wäre: +1 ab +0, +2 ab +1, Primling ab +0 |

### Cave (selten, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Loaded Die (`cave_loaded_die`) | +3 | 0.2M / 0.0 h | 147.4 / 596.9M / 2.6 | 147.4 / 596.9M / 2.6 | +0.0 % | Ersatzzeit fraglich kurz |

### Shield M (Fun Tokens) (selten, Upgrade)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Shield M (`mshield`) | +7 | 3.6M / 0.0 h | 48.2 / 357.1M / 0.0 | 48.2 / 357.1M / 0.0 | +0.0 % | Drop-Zeit "nie" |

### Orbs (selten, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Orb of Intelligence (`orbofint`) | +3 | 38.4M / 16.0 h | 90.9 / 3.2M / 0.0 | 44.0 / 63.5M / 6.5 | +90.8 % | eigene Zeile wäre: +1 ab +0, +2 ab +1, Primling ab +0 |
| Orb of Strength (`orbofstr`) | +3 | 0.7M / 0.0 h | 90.9 / 3.2M / 0.0 | 90.9 / 3.2M / 0.0 | +0.0 % | Drop-Zeit "nie" |
| Orb of Dexterity (`orbofdex`) | +3 | 0.7M / 0.0 h | 90.9 / 3.2M / 0.0 | 90.9 / 3.2M / 0.0 | +0.0 % | Drop-Zeit "nie" |

### Seltene Funde (selten, Compound)

| Gegenstand | bis | Kopienwert +0 | Gruppenplan: Kopien / Gold / Primlings | berechnet: Kopien / Gold / Primlings | Abweichung | Hinweis |
|---|---|---|---|---|---|---|
| Sucker Punch (`suckerpunch`) | +2 | 9.6M / 0.0 h | 18.8 / 72.8M / 0.0 | 18.8 / 72.8M / 0.0 | +0.0 % |  |
