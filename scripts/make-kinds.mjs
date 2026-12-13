// One-off helper that wrote data/kinds.json from a compact table. Kept so the
// table is easy to edit: run `node scripts/make-kinds.mjs` after changing it.
import { writeFileSync } from "node:fs";

const M = "morning", D = "midday", A = "afternoon", E = "evening", N = "night";
// [id, name, group, vibes, setting, timesOfDay, minutes, costForTwo, source, blurb, extras]
const rows = [
  // outdoors
  ["sunset-spot", "Sunset spot", "outdoors", ["romantic", "chill"], "outside", [A, E], 60, [0, 0], "spots", "Watch the sun go down from somewhere with a view."],
  ["sunrise-spot", "Sunrise spot", "outdoors", ["romantic", "adventurous"], "outside", [M], 60, [0, 0], "spots", "Get up early and watch the day start from a quiet lookout.", { extraFoodForTwo: [0, 20] }],
  ["hike-short", "Short hike", "outdoors", ["active", "chill"], "outside", [M, D, A], 90, [0, 10], "spots", "An easy trail you can finish in under two hours."],
  ["hike-big", "Big hike", "outdoors", ["active", "adventurous"], "outside", [M, D], 240, [0, 15], "spots", "A half-day trail with real views and tired legs.", { extraFoodForTwo: [0, 25] }],
  ["picnic", "Picnic", "outdoors", ["romantic", "chill"], "outside", [D, A], 120, [0, 0], "spots", "A blanket, snacks, and nowhere to be.", { extraFoodForTwo: [0, 30] }],
  ["shoreline-walk", "Shoreline walk", "outdoors", ["chill", "romantic"], "outside", [M, D, A], 75, [0, 10], "spots", "A flat walk along the water."],
  ["botanical-garden", "Botanical garden", "outdoors", ["romantic", "chill"], "outside", [M, D, A], 90, [0, 40], "spots", "Wander a garden and see what is in bloom."],
  ["farmers-market", "Farmers market", "outdoors", ["social", "chill"], "outside", [M, D, A], 75, [0, 0], "events", "Graze the stalls and build tonight's dinner.", { extraFoodForTwo: [10, 35] }],
  ["stargazing", "Stargazing", "outdoors", ["romantic", "adventurous"], "outside", [E, N], 90, [0, 0], "events", "Find a dark spot or a public telescope and look up."],
  ["guided-walk", "Guided walk", "outdoors", ["adventurous", "chill"], "outside", [M, D, A], 120, [0, 20], "events", "Follow someone who knows the stairways, the history or the birds."],
  ["bike-ride", "Bike ride", "outdoors", ["active", "adventurous"], "outside", [M, D, A], 120, [0, 40], "spots", "A ride with a view and a snack stop."],
  ["paddle", "Paddle", "outdoors", ["active", "adventurous"], "outside", [M, D, A], 90, [30, 80], "spots", "Rent a kayak, canoe or pedal boat and get on the water."],
  // food
  ["new-restaurant", "New restaurant", "food", ["adventurous", "romantic"], "inside", [D, E], 90, [50, 110], "spots", "Try a place that just opened."],
  // A good restaurant that is not new (Blake, 2026-12-13: many more food options in every area).
  ["dinner-out", "Dinner out", "food", ["romantic", "cozy"], "inside", [D, E], 90, [50, 130], "spots", "A proper dinner somewhere worth dressing up a little for."],
  ["brunch", "Brunch", "food", ["cozy", "chill"], "either", [M, D], 90, [35, 70], "spots", "A slow, late breakfast."],
  ["cheap-eats-crawl", "Cheap eats crawl", "food", ["adventurous", "social"], "either", [D, A, E], 120, [20, 45], "spots", "Share small, cheap bites at three or four stops."],
  ["dessert-crawl", "Dessert crawl", "food", ["cozy", "romantic"], "either", [A, E], 75, [12, 30], "spots", "Skip dinner out and go straight to the sweets."],
  ["food-truck-night", "Food truck night", "food", ["social", "chill"], "outside", [E], 90, [25, 50], "spots", "Eat your way around a ring of food trucks."],
  ["takeout-park-picnic", "Takeout and a park", "food", ["chill", "romantic"], "outside", [D, A], 90, [20, 45], "spots", "Pick up takeout and eat it in a park nearby."],
  ["cooking-class", "Cooking class", "food", ["social", "adventurous"], "inside", [A, E], 150, [120, 250], "spots", "Learn to make something new together."],
  ["wine-cider-tasting", "Tasting room", "food", ["romantic", "social"], "either", [A, E], 90, [30, 70], "spots", "Share a tasting flight at a winery, cidery, brewery or distillery."],
  // culture
  ["free-museum-day", "Free museum day", "culture", ["chill", "cozy"], "inside", [M, D, A], 120, [0, 0], "events", "A museum on the day it costs nothing."],
  ["art-walk", "Art walk", "culture", ["social", "adventurous"], "either", [A, E], 120, [0, 0], "events", "Gallery hop on a night when every door is open."],
  ["gallery-opening", "Gallery opening", "culture", ["social", "cozy"], "inside", [E], 75, [0, 0], "events", "A new show, a glass of something, and people watching."],
  ["live-music-free", "Free live music", "culture", ["social", "chill"], "either", [A, E, N], 120, [0, 30], "spots", "Live music with no cover charge."],
  ["live-music", "Live music", "culture", ["social", "romantic"], "inside", [E, N], 120, [40, 100], "spots", "A concert in a room small enough to see the players' hands."],
  ["comedy-show", "Comedy show", "culture", ["social", "cozy"], "inside", [E, N], 120, [20, 70], "spots", "An evening of strangers telling jokes."],
  ["theater", "Theater", "culture", ["romantic", "cozy"], "inside", [A, E], 150, [20, 120], "spots", "A play, or a movie in a grand old theater."],
  ["talk-lecture", "Talk or lecture", "culture", ["cozy", "adventurous"], "inside", [A, E], 90, [0, 30], "events", "Learn something odd together, then argue about it."],
  ["outdoor-movie", "Outdoor movie", "culture", ["romantic", "chill"], "outside", [E, N], 150, [0, 20], "events", "A film under the sky. Bring a blanket."],
  ["bookstore-cafe", "Bookstore and a cafe", "culture", ["cozy", "chill"], "inside", [M, D, A, E], 90, [10, 40], "spots", "Browse the shelves, pick a book for each other, then coffee."],
  ["game-cafe", "Games night out", "culture", ["cozy", "social"], "inside", [D, A, E, N], 120, [16, 50], "spots", "A board game cafe or an escape room: play something together."],
  // active
  ["dance", "Dancing", "active", ["active", "social", "romantic"], "inside", [E, N], 120, [0, 40], "spots", "A drop-in class or a social dance night."],
  ["climbing-gym", "Climbing gym", "active", ["active", "adventurous"], "inside", [D, A, E], 120, [50, 90], "spots", "Day passes and rental shoes at a climbing gym."],
  ["roller-skating", "Skating", "active", ["active", "social"], "either", [A, E], 120, [20, 50], "spots", "Lace up for a public skate session."],
  ["bowling-arcade", "Bowling or arcade", "active", ["social", "active"], "inside", [A, E, N], 120, [20, 60], "spots", "Bowling, pinball or arcade games. Loser buys snacks."],
  ["bike-party", "Bike party", "active", ["active", "social"], "outside", [E, N], 180, [0, 0], "events", "A big, slow, friendly group ride with music."],
  // events
  ["street-fair", "Street fair", "events", ["social", "adventurous"], "outside", [D, A, E], 120, [0, 0], "events", "Closed streets, food stalls, music and makers.", { extraFoodForTwo: [10, 40] }],
  ["festival", "Festival", "events", ["social", "adventurous"], "either", [D, A, E], 180, [0, 60], "events", "A festival worth planning the day around.", { extraFoodForTwo: [10, 40] }],
  ["holiday-market-lights", "Holiday market or lights", "events", ["romantic", "cozy"], "either", [A, E], 90, [0, 40], "events", "Seasonal lights, markets and something warm to drink."],
  ["seasonal", "Seasonal special", "events", ["adventurous", "romantic"], "either", [M, D, A, E], 120, [0, 50], "events", "Something that only happens this time of year."],
  // micro-adventure
  ["ferry-ride", "Ferry ride", "micro-adventure", ["romantic", "adventurous"], "either", [M, D, A, E], 120, [20, 40], "spots", "Take the ferry across the bay just for the ride."],
  ["bart-explore", "BART to somewhere new", "micro-adventure", ["adventurous", "chill"], "either", [D, A, E], 180, [10, 50], "template", "Ride BART to a stop neither of you has explored, get off, and wander.",
    { areas: ["eastbay"], ideas: ["Rockridge", "North Berkeley", "Fruitvale", "Lake Merritt", "El Cerrito Plaza", "16th St Mission", "24th St Mission", "Glen Park", "Ashby", "MacArthur", "19th St Oakland", "Embarcadero", "Orinda", "Lafayette", "Walnut Creek", "Castro Valley"] }],
  ["tourists-at-home", "Tourists in our own city", "micro-adventure", ["adventurous", "chill"], "either", [M, D, A], 120, [0, 50], "spots", "Do the thing visitors do that you never have."],
  ["steam-train-carousel", "Steam train or carousel", "micro-adventure", ["romantic", "chill"], "outside", [D, A], 60, [8, 20], "spots", "Ride something small and old fashioned, just because."],
  // home
  ["cook-new-cuisine", "Cook a new cuisine", "home", ["cozy", "adventurous"], "inside", [A, E], 150, [20, 50], "template", "Pick a cuisine neither of you has cooked and make dinner together.",
    { ideas: ["Ethiopian", "Thai", "Peruvian", "Korean", "Georgian", "Lebanese", "Sichuan", "Oaxacan", "Filipino", "Persian", "Vietnamese", "Moroccan"] }],
  ["themed-movie-night", "Themed movie night", "home", ["cozy", "chill"], "inside", [E, N], 150, [0, 20], "template", "Pick a theme, make the snacks match, and leave the phones in another room.",
    { ideas: ["a film from the year you met", "a country neither of you has visited", "each other's childhood favorite", "a bad movie on purpose", "a classic you both pretend to have seen", "an animated double feature", "a director's first film"] }],
  ["game-night", "Game night", "home", ["cozy", "chill"], "inside", [E, N], 120, [0, 15], "template", "Two-player games, a scoreboard, and a silly prize.",
    { ideas: ["cards and a running tally", "a cooperative board game", "a jigsaw puzzle and a playlist", "a video game neither of you has played", "trivia you write for each other"] }],
  ["at-home-tasting", "At-home tasting", "home", ["cozy", "romantic"], "inside", [A, E], 90, [15, 50], "template", "A blind tasting at the kitchen table, scored seriously.",
    { ideas: ["three chocolates", "local cheeses", "hot sauces", "olive oils", "three bottles of wine under $15", "ice creams", "teas", "sparkling waters"] }],
];

const kinds = rows.map(([id, name, group, vibes, setting, timesOfDay, typicalMinutes, typicalCostForTwo, source, blurb, extras]) => ({
  id, name, group, vibes, setting, timesOfDay, typicalMinutes, typicalCostForTwo, source, blurb, ...(extras ?? {}),
}));
writeFileSync("data/kinds.json", JSON.stringify(kinds, null, 2) + "\n");
console.log(`${kinds.length} kinds written`);
