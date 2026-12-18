// "Let’s Bake" (was "Create your own baby", renamed by Logan 2026-12-17): the sourdough starter series. Logan 2026-12-16: an educational series that helps people make and
// keep their own starter, built after King Bee Ai's Bee-Better Education courses (course page, one page per lesson, a
// self-check quiz at 80%, a certificate made in the browser). Everything here is copy; the page is views/Starter.tsx.
// Progress, the quiz result and the certificate stay in the visitor's browser only (localStorage bk.starter.*).

export interface Block { h: string; p?: string[]; list?: string[]; steps?: [string, string][]; table?: [string, string][] }
export interface Lesson { id: string; title: string; short: string; lead: string; minutes: number; blocks: Block[]; facts: string[] }
export interface Question { q: string; options: string[]; ok: number; why: string }

export const series = {
  id: 'starter',
  name: 'Let’s Bake',
  kicker: 'The starter series',
  lede: 'Every loaf we bake starts with a jar of flour and water that is alive. This free series shows you how to raise one of your own, from scratch or from our dried ancient starter, and how to keep it happy for years.',
  meta: ['About 45 minutes to read', '8 short lessons', 'A baby journal that spots trouble early', '10-question check-in'],
  about: [
    'A sourdough starter is a pet that lives on your counter. Feed it flour and water and it rises, bubbles and smells of yogurt and green apples; forget it and it sulks. We call ours the baby, because for the first week or two that is exactly how it behaves.',
    'Start from nothing but flour and water, or wake up a packet of our dried ancient starter. Then grow it, move it, measure it, use up the extras in cookies, crackers and pancakes, and keep an eye on it with the baby journal, which notices problems before they become one.',
  ],
  learn: [
    'Two ways to begin: from new, or by waking our dried ancient starter',
    'The first grow, day by day, including the quiet spell that makes people give up',
    'Moving it to a clean jar, weighing every feed, and what to do with the discard',
    'Each rise and fall, and how to manage fermentation with warmth, ratios and the fridge',
    'Discard cookies, crackers and pancakes, so nothing is wasted',
    'A daily and weekly check, and a journal that flags trouble early',
    'How to tell it is ready, and how to use it in your first loaf',
  ],
  note: 'A healthy starter is very hard to get wrong, but throw it out and start again if you ever see fuzzy mold or pink or orange streaks. When in doubt, start over: it costs only a few days and a little flour.',
  pass: 8,
}

/** The free dried starter for members: a $0 pantry product in the store (slug below), one per member's order.
 *  Off for now (Logan 2026-12-18: "remove the free starter from the products for now"): offered = false hides the
 *  "Adopt our ancient starter" card, the lesson buttons and the "Members get a packet free" line.
 *  The story line is a stand-in until Logan gives the starter's real history. */
export const ancient = {
  offered: false,
  slug: 'ancient-starter',
  name: 'Ancient starter, dried',
  line: 'Dried flakes of the long-lived starter we bake with, ready to wake in your kitchen. Free for members.',
}

const ancientOffer = ancient.offered ? ['Members get a packet free: add it to any pickup order.'] : []

const lessonsList: Lesson[] = [
  {
    id: 'meet-your-baby', title: 'Meet your baby', short: 'What a starter is, what lives in it, and why it makes bread rise.', minutes: 4,
    lead: 'A starter is flour and water that wild yeast and friendly bacteria have moved into. Give them food and warmth and they make the gas that lifts the loaf and the acids that give sourdough its flavor.',
    blocks: [
      { h: 'Who lives in the jar', p: ['Flour carries wild yeasts and lactic acid bacteria on every grain. Mix it with water and they wake up. The yeasts make carbon dioxide, which is what puffs the dough. The bacteria make lactic and acetic acid, which give the tang and help the bread keep.', 'The two get along: the acid keeps unwanted microbes out, and the yeasts are happy in it. After a week or two the jar settles into a steady little community that is yours alone.'] },
      { h: 'Why we call it a baby', p: ['For the first days it needs feeding on a schedule, it is moody, and it changes every time you look at it. Later it grows up: it can sit in the fridge for a week and bounce back after a feed.'] },
      { h: 'What it is not', p: ['A starter is not yeast from a packet, and it is not a dough. It is the living part you add to a dough. A loaf usually needs only 50 to 100 grams of it.'] },
    ],
    facts: ['Starters can be kept going for decades. Some bakeries use ones older than the bakery.', 'The same starter tastes a little different in every kitchen, because of the flour, the water and the warmth.', 'Lactic acid is the same mild acid found in yogurt.'],
  },
  {
    id: 'two-ways-to-begin', title: 'Two ways to begin', short: 'Start from new with flour and water, or wake our dried ancient starter. And the few things you need.', minutes: 5,
    lead: 'You can raise a baby from nothing but flour and water, or adopt one that is already grown and has been dried to sleep. Either way the kit is the same and very small.',
    blocks: [
      { h: 'Start from new', p: ['Flour and water, a warm spot and about one to two weeks. You catch the wild yeast that is already on the flour. It is the slower way, and the most satisfying.'] },
      { h: 'Wake the ancient powder', p: ['Our dried starter is a grown, settled culture that has been dried into flakes so it can sleep in a packet. It already knows how to raise bread, so it usually wakes and rises within three to seven days.'].concat(ancientOffer) },
      { h: 'The kit', list: ['A clear glass jar of about 1 liter (a quart), so you can watch it rise. A wide mouth makes stirring easy.', 'A kitchen scale that reads in grams. Cups vary too much for something this small.', 'A spoon or small spatula, and a rubber band or tape to mark the level after each feed.', 'A loose lid or a cloth. Gas must escape, so never screw a lid on tight.', 'A second clean jar, for moving day.'] },
      { h: 'Flour and water', p: ['To start from new, use whole grain flour: whole rye or whole wheat. It carries more wild yeast and food, so it starts faster. Once lively, feed it unbleached bread or all-purpose flour, with a little whole grain if you like. Avoid bleached flour.', 'Use water you would drink, lukewarm, about 80°F (27°C). If your tap water tastes of chlorine, use filtered water.'] },
      { h: 'A warm spot', p: ['Starters like 75 to 80°F (24 to 27°C). On top of the fridge, or in the oven with only the light on (leave a note on the door), both work. In a cold apartment it still works, just more slowly.'] },
    ],
    facts: ['A rubber band around the jar at the level after feeding is the easiest way to see how much it rose.', 'Dried starter keeps for many months in a cool, dry cupboard.'],
  },
  {
    id: 'first-grow', title: 'The first grow', short: 'Day by day from new, and how to wake the dried powder.', minutes: 7,
    lead: 'This is the part that takes patience. Feed it on schedule, keep it warm, and do not judge it by the first few days.',
    blocks: [
      { h: 'From new, day by day', steps: [
        ['Day 1', 'Mix 50 g whole rye or whole wheat flour with 50 g lukewarm water until no dry flour is left. Scrape down the sides, mark the level, cover loosely and leave it somewhere warm.'],
        ['Day 2', 'A few bubbles, or nothing at all. Both are fine. Stir and leave it.'],
        ['Day 3', 'It may have puffed up fast and smell strange, even like cheese. That early burst comes from bacteria that do not last. Keep 50 g, discard the rest, and feed 50 g flour and 50 g water.'],
        ['Days 4 and 5', 'It often goes quiet and looks dead. It is not. The acid is rising and the early bacteria are giving way to the ones you want. Keep feeding once a day.'],
        ['Days 6 and 7', 'Bubbles come back, it rises after each feed and smells pleasantly sour. If it is rising well, feed twice a day, about 12 hours apart.'],
        ['Days 8 to 14', 'Keep going until it doubles within 4 to 8 hours of a feed, three days running. In a cool kitchen this can take a little longer.'],
      ] },
      { h: 'Waking the ancient powder', steps: [
        ['Day 1, morning', 'Stir 5 g of dried flakes into 25 g lukewarm water and leave 30 minutes to soften. Stir in 25 g flour, mark the level, cover loosely and keep warm.'],
        ['Day 2', 'Stir in 25 g flour and 25 g water. Expect only a few bubbles.'],
        ['Day 3 on', 'Keep 50 g, discard the rest, and feed 50 g flour and 50 g water once a day. Most packets are rising within three to seven days.'],
        ['When it doubles', 'Once it doubles within 8 hours of a feed, it is awake. Move it to a clean jar and carry on as in the lessons that follow.'],
      ] },
    ],
    facts: ['The quiet spell around days 3 to 5 is the most common reason people give up. Keep feeding.', 'A little white flour from day 5 or so makes the bubbles and the rise easier to see.'],
  },
  {
    id: 'transfer-measure-discard', title: 'Transfer, measuring and discard', short: 'Moving day, weighing every feed, and why you throw some away.', minutes: 6,
    lead: 'Three small habits keep a starter healthy for years: a clean jar, a scale, and the discard.',
    blocks: [
      { h: 'Moving to a clean jar', p: ['Dried bits on the rim and sides can spoil. Every week or two, and whenever the jar looks crusty, move your baby: weigh what you are keeping into a clean jar, feed it there, mark the level, and wash the old jar in hot soapy water.'] },
      { h: 'Measuring', steps: [
        ['Tare', 'Put the clean jar on the scale and set it to zero.'],
        ['Keep', 'Spoon in the starter you are keeping, for example 50 g.'],
        ['Feed', 'Zero again and add the flour, then zero again and add the water.'],
        ['Mark', 'Stir until no dry flour is left, scrape the sides down, and put the band at the top of the starter.'],
      ] },
      { h: 'The discard', p: ['If you kept it all you would soon have a bucket, and the yeasts would run out of food. So before each feed you keep a little and take the rest out. That is the discard.', 'In the first week, throw it away: it is too young to taste good. Once your baby is grown, keep the discard in a covered jar in the fridge for up to a week and use it in cookies, crackers and pancakes (lesson 6).'] },
    ],
    facts: ['Write the weight of the empty jar on a piece of tape on its side. Then you can weigh the starter without tipping it out.', 'Small amounts are easier: 20 g of starter fed 20 g each is plenty between bakes.'],
  },
  {
    id: 'each-rise', title: 'Each rise, and managing fermentation', short: 'Ratios, rise, peak and fall, warmth, and living with it in the fridge.', minutes: 7,
    lead: 'A grown baby lives to a rhythm: it eats, it rises, it peaks, it falls. You steer that rhythm with three dials: how much you feed, how warm it is, and the fridge.',
    blocks: [
      { h: 'Rise, peak and fall', p: ['After a feed it grows, domes on top, then flattens and slowly sinks. The peak, when the dome just starts to flatten, is when it is strongest. That is the time to bake with it or feed it again.'] },
      { h: 'Dial 1: the ratio', p: ['Feeds are written starter to flour to water, by weight. 1:1:1 is 50 g starter, 50 g flour, 50 g water. A bigger feed takes longer to peak.'], table: [['1:1:1', 'Peaks in about 4 to 6 hours when warm. A quick boost.'], ['1:2:2', 'Peaks in about 6 to 8 hours. An everyday feed.'], ['1:5:5', 'Peaks in about 10 to 12 hours. Good overnight, or in a warm kitchen.']] },
      { h: 'Dial 2: warmth', p: ['Every few degrees warmer makes it faster and milder; cooler makes it slower and sharper. Lukewarm water speeds up a cold kitchen. In summer, cool water slows it down.'] },
      { h: 'Dial 3: the fridge', p: ['If you bake once a week or less, keep it in the fridge. Feed it, leave it out an hour or two, then refrigerate, and feed it about once a week.', 'The day before you bake, take it out and give it one or two feeds at room temperature until it is rising well again.'] },
      { h: 'Going away', p: ['It will survive two or three weeks in the fridge. It may come back with grey liquid on top and a sharp smell: pour the liquid off and give it two or three feeds. For longer, spread a thin layer on baking paper, let it dry, crumble it and keep it in a sealed jar. That is your spare, and exactly how our ancient powder is made.'] },
    ],
    facts: ['A thicker starter (less water) rises more slowly and tastes milder. A wetter one works faster and tastes sharper.', 'A spoonful of dried starter can wake up again after months with a few feeds.'],
  },
  {
    id: 'using-the-extras', title: 'Using the extras', short: 'Discard cookies, crackers and pancakes, so nothing goes to waste.', minutes: 6,
    lead: 'Discard has no rising power to speak of, but it has flavor. Kept in the fridge for up to a week, it makes some of the best things in this kitchen.',
    blocks: [
      { h: 'Discard pancakes (serves 2 to 3)', steps: [
        ['Mix', '200 g discard, 1 egg, 100 g milk, 100 g flour, 1 tablespoon sugar, ½ teaspoon baking soda, a pinch of salt and 2 tablespoons melted butter.'],
        ['Rest', 'Leave 10 minutes. It will turn bubbly as the soda meets the acid.'],
        ['Cook', 'Ladle onto a buttered pan over medium heat. Flip when bubbles break on top.'],
      ] },
      { h: 'Discard crackers', steps: [
        ['Mix', '200 g discard, 100 g flour, 40 g olive oil and ½ teaspoon salt into a soft dough. Rest 30 minutes.'],
        ['Roll', 'Roll very thin on baking paper, brush with oil, scatter flaky salt or seeds, and score into squares.'],
        ['Bake', '350°F (175°C) for 20 to 25 minutes, until golden. Cool on the tray, then snap apart.'],
      ] },
      { h: 'Discard chocolate chip cookies (about 16)', steps: [
        ['Cream', '115 g soft butter with 150 g brown sugar. Beat in 1 egg yolk, 100 g discard and 1 teaspoon vanilla.'],
        ['Fold', 'Add 190 g flour, ½ teaspoon baking soda, ½ teaspoon salt and 170 g chopped chocolate.'],
        ['Chill and bake', 'Chill an hour. Scoop, then bake at 350°F (175°C) for 11 to 13 minutes.'],
      ] },
    ],
    facts: ['Discard waffles work too: use the pancake batter with an extra tablespoon of butter.', 'Our own sea salt crackers start the same way. If you would rather not roll, they are on the rack most weeks.'],
  },
  {
    id: 'checking-and-monitoring', title: 'Checking and monitoring', short: 'A one-minute daily check, a weekly check, and the signs to catch early.', minutes: 6,
    lead: 'Most starter problems creep in over a few days. A minute of looking each day, and a line in the baby journal after each feed, catches them while they are easy to fix.',
    blocks: [
      { h: 'The one-minute daily check', list: ['Look: how far above the band is it, and are there bubbles all the way through?', 'Smell: yogurt, apples or beer is good. Sharp, like nail polish, means hungry.', 'Top: any liquid, any crust, any color you did not expect?', 'Note it: one line in the baby journal below. It takes ten seconds.'] },
      { h: 'The weekly check', list: ['Move it to a clean jar.', 'Look back over the journal: is it rising as high, and as fast, as last week?', 'Check the room: a change of season changes your baby. Adjust the ratio or the spot.', 'If you have not dried a spare yet, dry one.'] },
      { h: 'What it is telling you', table: [
        ['Grey or dark liquid on top (hooch)', 'Hungry. Pour it off for a milder taste or stir it in for a sharper one, then feed.'],
        ['Smells of nail polish remover', 'Very hungry. Feed it, and try a bigger feed (1:2:2 or 1:5:5).'],
        ['Smells of yogurt, apples or beer', 'Happy. Carry on.'],
        ['Barely rises in a cold kitchen', 'Too cool. Move it somewhere warmer, or feed with lukewarm water.'],
        ['Rises and falls within two hours', 'Too warm or too small a feed. Use a bigger feed or a cooler spot.'],
        ['Thin and runny, few bubbles', 'Use a little less water for a while, or some whole grain flour.'],
        ['A dry crust on top', 'Scrape it off, feed, and cover a little better.'],
      ] },
      { h: 'When to start again', p: ['Throw it out, wash the jar and start over if you see fuzzy mold of any color, or pink, orange or red streaks or patches. Do not try to scrape it off. A dry crust is not mold. If you dried a spare, this is where it pays for itself.'] },
    ],
    facts: ['Hooch is alcohol made by hungry yeast. It is harmless.', 'A starter that has turned too sour is easy to fix: two or three bigger feeds bring it back.'],
  },
  {
    id: 'ready-and-first-bake', title: 'Ready, and your first bake', short: 'How to tell it is grown up, the float test, and naming it.', minutes: 5,
    lead: 'Your baby is grown when it is reliable, not when it is a certain age.',
    blocks: [
      { h: 'Signs it is ready', list: ['It at least doubles within 4 to 8 hours of a feed at room temperature, three days in a row.', 'It is full of bubbles all the way through and domed at the peak.', 'It smells pleasantly sour and a little sweet, not sharp.', 'It is thick and stretchy when you pull a spoon out.'] },
      { h: 'The float test', p: ['Drop a teaspoon of starter at its peak into water. If it floats, it is full of gas and ready. If it sinks it may still be fine, especially if it is mostly whole grain, so trust the rise more than the float.'] },
      { h: 'Your first loaf', p: ['Most recipes use the starter at its peak, or a levain: a small separate batch built from a spoonful of starter, flour and water the night before. Either way you keep some back and feed it, so the baby lives on.', 'Expect the first loaves to be a little dense. The starter keeps getting stronger for weeks, and so will your bread.'] },
      { h: 'Name it', p: ['Every baby needs a name. Bakers name theirs after grandparents, pets and bad puns. Pass the check-in and you can print a birth certificate with its name and yours.'] },
    ],
    facts: ['A ready starter can lift a loaf on its own, with no packet yeast.', 'Give a spoonful to a friend and your baby has a sibling.'],
  },
]
export const lessons = lessonsList

/** Where the extras lead: the other courses this series connects to. Only this one is written so far. */
export const courses = [
  { id: 'starter', title: 'Let’s Bake', line: 'Raise and keep your own sourdough starter.', live: true },
  { id: 'first-loaf', title: 'Your first country loaf', line: 'From a ripe starter to a crackling boule, over two days.', live: false },
  { id: 'discard-kitchen', title: 'The discard kitchen', line: 'Crackers, pancakes, cookies, flatbreads and more from the extras.', live: false },
  { id: 'focaccia', title: 'Sourdough focaccia', line: 'The olive oil focaccia from our rack, made at home.', live: false },
]

export const quiz: Question[] = [
  { q: 'What makes the gas that lifts a sourdough loaf?', options: ['Lactic acid bacteria', 'Wild yeast', 'Baking soda in the flour'], ok: 1, why: 'Wild yeast makes the carbon dioxide; the bacteria make the acids.' },
  { q: 'Which flour gets a starter from new going fastest?', options: ['Bleached all-purpose', 'Whole rye or whole wheat', 'Cake flour'], ok: 1, why: 'Whole grain flour carries more wild yeast and food.' },
  { q: 'Waking dried starter, what comes first?', options: ['Flakes straight into flour', 'Soak the flakes in lukewarm water for 30 minutes', 'Put the packet in the fridge overnight'], ok: 1, why: 'Soften the flakes in water first, then stir in flour.' },
  { q: 'On day 4 your new starter goes quiet and looks dead. What do you do?', options: ['Throw it out and start again', 'Keep feeding once a day', 'Stop feeding until it bubbles'], ok: 1, why: 'The quiet spell is normal. Keep feeding.' },
  { q: 'In a 1:2:2 feed with 50 g of starter, how much flour do you add?', options: ['50 g', '100 g', '250 g'], ok: 1, why: 'Starter to flour to water by weight: 50, 100, 100.' },
  { q: 'What is the discard from a grown starter good for?', options: ['Nothing, it must be thrown away', 'Cookies, crackers and pancakes', 'Feeding back to the starter'], ok: 1, why: 'Kept in the fridge up to a week, it is good in cookies, crackers and pancakes.' },
  { q: 'Your kitchen is cold and the starter barely rises. What helps?', options: ['A smaller jar', 'A warmer spot or lukewarm water', 'More salt'], ok: 1, why: 'Warmth speeds it up.' },
  { q: 'Grey liquid has gathered on top. What does it mean?', options: ['It is hungry', 'It has gone bad', 'It has too much flour'], ok: 0, why: 'Hooch means hungry. Pour it off or stir it in, then feed.' },
  { q: 'Which of these means throw it out and start again?', options: ['A sharp, sour smell', 'Pink or orange streaks', 'A dry crust on top'], ok: 1, why: 'Pink, orange or red streaks, or fuzzy mold, mean start over.' },
  { q: 'When is a starter ready to bake with?', options: ['On day 5, whatever it looks like', 'When it doubles within 4 to 8 hours of a feed, three days running', 'As soon as it smells sour'], ok: 1, why: 'Ready means reliable, not a certain age.' },
]
