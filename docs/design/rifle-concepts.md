# New Rifle Concepts (reference)

Four energy-rifle silhouettes proposed as directions for a new rifle, matching the Mantis
plasma aesthetic (GUN palette body + cyan plasma accents). Rendered preview:
`docs/design/rifle-concepts.png`. We are developing these one by one (A -> D):
design -> solo-tune -> lock -> next.

Run format matches `src/starfarer/weapons.js` weapon sprites: `{ y, x, w, c }` horizontal
pixel strips. `+x` = forward (muzzle), `+y` = up. Colors are GUN palette keys or plasma
ramp `PL_core / PL_hot / PL_mid / PL_glow` (cyan: #ffffff / #bdf3ff / #86e6f3 / #23607f).

## A - Carbine (compact, top rail + plasma chamber)
Workhorse two-hand gun: short barrel, top optic rail, small plasma chamber over the grip.
```
(1,-3,13,EDGE),(0,-3,1,GRIP),(0,-2,1,LIT),(0,-1,2,BODY),
(0,1,1,PL_core),(0,2,1,PL_hot),(0,3,1,PL_mid),(0,4,5,BODY),(0,9,1,DET),
(2,-1,4,LIT),(-1,0,2,GRIP),(-2,0,1,GRIPD),
(-1,2,2,BODY),(-2,2,2,GRIP),(-3,2,2,GRIPD)
```

## B - Marksman (long barrel, scope, plasma line)
Long-range/DMR: long barrel with a plasma line running its length, scope on top.
```
(1,-3,18,EDGE),(0,-3,2,GRIP),(0,-1,4,BODY),
(0,3,1,PL_core),(0,4,2,PL_hot),(0,6,3,PL_mid),(0,9,2,PL_glow),
(0,11,3,BODY),(0,14,1,LIT),(0,15,1,DET),
(2,1,5,BODY),(3,2,3,LIT),(2,1,1,DET),
(-1,-1,2,GRIP),(-2,-1,2,GRIPD),(-1,2,2,BODY),(-2,2,1,GRIP)
```

## C - Bullpup (rear plasma core, short + aggressive)
Stubby: plasma core sits at the rear behind the grip, short forward barrel.
```
(2,-4,14,EDGE),(1,-4,7,BODY),(0,-4,7,BODY),
(1,-3,1,PL_core),(1,-2,1,PL_hot),(1,-1,2,PL_mid),(0,-2,2,PL_glow),
(3,-2,4,LIT),(1,3,6,BODY),(0,3,6,BODY),(1,9,1,LIT),(0,9,1,DET),
(-1,0,2,GRIP),(-2,0,2,GRIPD)
```

## D - Pulse (heavy, heat fins, big plasma core)
Slow heavy-hitter: boxy receiver, heat-sink fins on top, big plasma core, blunt muzzle.
```
(3,-3,2,LIT),(3,-1,1,LIT),(3,1,1,LIT),(2,-3,14,EDGE),
(1,-3,13,BODY),(0,-3,13,BODY),
(1,1,1,PL_core),(1,2,1,PL_hot),(1,3,2,PL_mid),(0,1,1,PL_hot),(0,2,1,PL_mid),(0,3,2,PL_glow),
(1,10,2,DET),(0,10,2,DET),(-1,0,2,GRIP),(-2,0,2,GRIPD),(-1,3,2,BODY),(-2,3,2,GRIP)
```
