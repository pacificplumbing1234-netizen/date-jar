<!-- slice: outdoors | title: Hikes, views and the outdoors | file: spots/outdoors.json -->
**Hikes, views and the outdoors**, researched in depth. Write them to `data/areas/{{AREA_ID}}/{{FILE}}`. Target: at least {{TARGET}} entries, of which at least 18 hikes and 8 views where the land has them. This is the part of the catalog people trust most: each entry is a specific outing two people can do, not just a park name.

One entry is one outing: a named route from a named trailhead, or a named viewpoint. A big park gives several entries (a short loop, a long one, a sunset spot), each with its own id.

- **Hikes** (`hike-short` under two hours, `hike-big` half a day): a `trail` with the route as the park's own map names it, and the miles, climb in feet and shape wherever the park's page or official trail map states them. Never borrow a number from a hiking site or a blog; leave out what the park does not state. When the route and numbers come from the park district's trail map or guidebook rather than the park's page, put that document's address in `trail.source`, so the independent check can find them. `address` is the staging area by name and road. `tips` (15 words at most): what matters most: shade, a gate that locks at closing, a parking fee, dogs, poison oak, cattle, a permit, summer heat.
- **Views** (`sunset-spot`, `sunrise-spot`): a `view` line (12 words at most) saying what is seen, and how far the walk from the car is (in `tips`). A drive-up counts as much as a summit.
- **Picnic** spots, **water** (`shoreline-walk`, `paddle` with the concession's hours and prices), **bike rides** on a paved trail (with its length), **public gardens**.

Official sources only: the regional park district, the city and county parks departments, the state parks system, water and utility agencies that open land to the public. For each entry from the park's page: gate hours (they change by season: use `until` on a seasonal row, or `["sunrise","sunset"]` when that is what the page says), parking or entry fee (`costForTwo` for one car), `seasons`, `bestTime`.

`geocodeQuery`: the park or staging area with its county ("Brushy Peak Regional Preserve, Alameda County, California"). If the park's page prints GPS coordinates for the staging area, add them.

Where to start: {{INDEX}}

In your report, add one line on which parks' official pages gave trail mileage and which did not.
