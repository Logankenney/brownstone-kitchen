// Baker’s Education (Logan 2026-12-18: "make the lets bake change to Baker's Education", with four courses: Making a Starter,
// Making our Ancient Starter, Starter Maintenance, Bread Storage). Was "Let’s Bake" (2026-12-17), first "Create your own baby"
// (2026-12-16): an educational series after King Bee Ai's Bee-Better Education courses (course page, one page per lesson, a
// self-check quiz at 80%, a certificate made in the browser). Everything here is copy; the page is views/Starter.tsx.
// Progress, the quiz result and the certificate stay in the visitor's browser only (localStorage bk.starter.*).
// Lesson ids are unique across every course: each lesson's page is #starter-<lesson id>, each course's #starter-<course id>.

export interface Block { h: string; p?: string[]; list?: string[]; steps?: [string, string][]; table?: [string, string][] }
export interface Lesson { id: string; title: string; short: string; lead: string; minutes: number; blocks: Block[]; facts: string[] }
export interface Course { id: string; title: string; short: string; kicker: string; lede: string; about: string[]; learn: string[]; note?: string; lessons: Lesson[]; checkin: boolean }
export interface Question { q: string; options: string[]; ok: number; why: string }

export const education = {
  name: 'Baker’s Education',
  kicker: 'Free courses from our kitchen',
  lede: 'Short, free courses from the kitchen that bakes your bread: raise a sourdough starter, make our ancient dried starter, keep a starter happy for years, and keep every loaf at its best once it is home.',
}

export const series = {
  id: 'making-a-starter',
  name: 'Making a Starter',
  kicker: 'Course 1 · The starter course',
  lede: 'Every loaf we bake starts with a jar of flour and water that is alive. This free series shows you how to raise one of your own, from scratch or from our dried ancient starter, and how to keep it happy for years.',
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
const ancientLessons: Lesson[] = [
  {
    id: 'what-makes-it-ancient', title: 'What makes it ancient', short: 'A starter kept alive for years, and why we dry ours into flakes.', minutes: 4,
    lead: 'Our ancient starter is the long-lived starter every Brownstone Kitchen loaf is raised with, dried into flakes so it can sleep in a jar and wake up in any kitchen.',
    blocks: [
      { h: 'Old starters', p: ['A starter never has to die. Feed it, keep back a spoonful, feed that, and the same community of yeast and bacteria carries on for as long as someone looks after it. Some bakeries raise their bread with starters older than the building they bake in.', 'Over years a kept starter settles: it rises on a steady clock, smells the same week after week, and shrugs off the odd missed feed. That steadiness is what you are getting in a packet of dried starter.'] },
      { h: 'Why dry it', p: ['A wet starter needs feeding every few days. Dried, it is asleep: no feeding, no fridge, no worry. It travels, it keeps for many months, and it is the best insurance a baker has. If the jar on the counter ever goes wrong, a spoonful of flakes brings it back in a few days.'] },
      { h: 'What this course covers', list: ['How we dry ours, so you can make the same from your own starter.', 'How to wake dried flakes, day by day.', 'How to keep a spare and pass it on.'] },
    ],
    facts: ['Drying does not kill the yeast and bacteria. They go dormant and wake when they meet flour and water again.', 'Bakers have dried starter to carry it on long journeys for centuries.'],
  },
  {
    id: 'drying-the-starter', title: 'Drying it, the way we do', short: 'Spread thin, dry slowly, crumble, and seal: our ancient starter from a lively jar.', minutes: 6,
    lead: 'Making dried starter takes a few minutes of work and two or three days of waiting. The one rule is to dry it slowly and coolly: heat kills it.',
    blocks: [
      { h: 'Step by step', steps: [
        ['Feed it', 'Feed your starter as usual and use it when it is at its peak, bubbly and domed. A strong starter dries into strong flakes.'],
        ['Spread it thin', 'Spoon 50 to 100 g onto a sheet of baking paper and spread it as thin as you can with a spatula, about 1 mm. Thin dries fast and evenly.'],
        ['Dry it slowly', 'Leave it uncovered at room temperature, out of the sun, for one to three days. No oven and no dehydrator above about 95°F (35°C). A fan in the room speeds it up.'],
        ['Check it', 'It is done when it is completely dry and snaps cleanly, with no soft or tacky patches. If in doubt, give it another day.'],
        ['Crumble it', 'Peel it off the paper and break it into flakes by hand, or pulse it to a coarse powder in a clean, dry grinder.'],
        ['Seal and label', 'Put it in a clean, dry jar or zip bag with a tight seal. Write the date and the starter’s name on it.'],
      ] },
      { h: 'What can go wrong', table: [
        ['Still bendy after three days', 'Too thick, or a humid room. Break it into pieces and give it another day or two.'],
        ['Mold or a strange color', 'It dried too slowly in a damp room. Throw it away and try again thinner, with air moving.'],
        ['Will not wake later', 'Usually dried with heat. Next time, room temperature only.'],
      ] },
    ],
    facts: ['100 g of starter dries to roughly 50 g of flakes, enough to wake it ten times over.', 'Only 5 g of flakes is needed to wake a whole new jar.'],
  },
  {
    id: 'waking-the-flakes', title: 'Waking the flakes', short: 'Soak, feed and wait: dried starter back to a lively jar in three to seven days.', minutes: 5,
    lead: 'A dried starter already knows how to raise bread. It just needs water, food and a few days of patience to remember.',
    blocks: [
      { h: 'Day by day', steps: [
        ['Day 1, morning', 'Stir 5 g of dried flakes into 25 g lukewarm water and leave 30 minutes to soften. Stir in 25 g flour, mark the level, cover loosely and keep warm, 75 to 80°F (24 to 27°C).'],
        ['Day 2', 'Stir in 25 g flour and 25 g water. Expect only a few bubbles.'],
        ['Day 3 on', 'Keep 50 g, discard the rest, and feed 50 g flour and 50 g water once a day.'],
        ['When it doubles', 'Once it doubles within 8 hours of a feed, it is awake. Move it to a clean jar and look after it as in the Starter Maintenance course.'],
      ] },
      { h: 'If it is slow', p: ['Warmth is everything here. A cold kitchen can add several days. Try the oven with only the light on, or on top of the fridge, and use lukewarm water for every feed. A spoonful of whole rye flour in a feed also wakes it faster.'] },
    ],
    facts: ['The first day or two often look like nothing is happening. That is normal.', 'Use unbleached flour and water you would drink; strong chlorine can slow it down.'],
  },
  {
    id: 'keeping-and-sharing', title: 'Keeping a spare, and passing it on', short: 'Where to keep dried starter, how long it lasts, and how to share it.', minutes: 4,
    lead: 'Once you have flakes, you never have to start from nothing again. Keep a jar back and share the rest.',
    blocks: [
      { h: 'Keeping it', list: ['A cool, dark, dry cupboard, in a jar or bag that seals tight.', 'It keeps for many months like this; the freezer keeps it longer still.', 'Keep it away from the stove, the dishwasher and anywhere damp.', 'Make a fresh batch every few months from your lively jar, so your spare is always recent.'] },
      { h: 'Passing it on', p: ['A spoonful of flakes in a small bag makes a good gift. Write on it the date, the starter’s name and the waking steps from the last lesson, or send the link to this course.'] },
    ],
    facts: ['Every starter you give away carries the same community of yeast and bacteria as yours.'],
  },
]

const maintenanceLessons: Lesson[] = [
  {
    id: 'feeding-rhythm', title: 'Your feeding rhythm', short: 'Counter or fridge, which ratio, and keeping it small.', minutes: 5,
    lead: 'A grown starter fits your week, not the other way round. Choose where it lives by how often you bake, then pick a feed that peaks when you are next around.',
    blocks: [
      { h: 'On the counter or in the fridge', table: [['Bake most days', 'Keep it on the counter and feed it once or twice a day.'], ['Bake once a week or less', 'Keep it in the fridge and feed it about once a week.'], ['Away for a month or more', 'Dry a spare (Making our Ancient Starter) and let the fridge jar rest.']] },
      { h: 'Pick the feed by the clock', p: ['Feeds are written starter to flour to water, by weight. A bigger feed takes longer to peak, so choose by when you will next be there.'], table: [['1:1:1', 'Peaks in about 4 to 6 hours when warm.'], ['1:2:2', 'Peaks in about 6 to 8 hours. The everyday feed.'], ['1:5:5', 'Peaks in about 10 to 12 hours. Overnight, or a warm kitchen.']] },
      { h: 'Keep it small', p: ['20 g of starter fed 20 g flour and 20 g water is plenty to keep between bakes. Less discard, less flour, and it fits a small jar in the fridge door.'] },
    ],
    facts: ['Warmer means faster and milder; cooler means slower and sharper.', 'A fridge starter fed once a week can go years without trouble.'],
  },
  {
    id: 'getting-ready-to-bake', title: 'Getting ready to bake', short: 'From the fridge to strong enough to lift a loaf, and keeping some back.', minutes: 4,
    lead: 'A starter straight from the fridge is sleepy. One or two feeds at room temperature bring it back to full strength.',
    blocks: [
      { h: 'The day before', steps: [
        ['Morning', 'Take it out of the fridge, keep 20 g and feed it 1:2:2 with lukewarm water.'],
        ['Evening', 'If it has doubled, it is ready. If not, feed it again and give it the night.'],
        ['Bake day', 'Use it at its peak, or build a levain from a spoonful of it the night before, as your recipe says.'],
      ] },
      { h: 'Always keep some back', p: ['Before the starter goes into the dough, put at least a spoonful back in the jar and feed it. That is next week’s bread. Forgetting this is the most common way a good starter is lost.'] },
    ],
    facts: ['If a cold starter rises well after one feed, you can skip the second.'],
  },
  {
    id: 'weekly-care', title: 'Weekly care', short: 'A clean jar, the discard, and a five-minute weekly check.', minutes: 4,
    lead: 'Five minutes once a week keeps a starter healthy for years.',
    blocks: [
      { h: 'The weekly check', list: ['Move it to a clean jar and wash the old one in hot soapy water.', 'Look back over the baby journal: is it rising as high, and as fast, as last week?', 'Check the season: a warmer or cooler kitchen changes your starter. Adjust the feed or the spot.', 'Keep the discard in a covered jar in the fridge for up to a week, for crackers, pancakes and cookies.', 'If you have no dried spare, make one.'] },
    ],
    facts: ['Write the weight of the empty jar on a piece of tape on its side, so you can weigh the starter without tipping it out.'],
  },
  {
    id: 'troubles-and-revivals', title: 'Troubles and revivals', short: 'What it is telling you, bringing back a neglected jar, and when to start again.', minutes: 6,
    lead: 'Nearly every starter problem is hunger, cold or heat, and nearly all of them are fixed in two or three feeds.',
    blocks: [
      { h: 'What it is telling you', table: [
        ['Grey or dark liquid on top (hooch)', 'Hungry. Pour it off or stir it in, then feed.'],
        ['Smells of nail polish remover', 'Very hungry. Feed it, and use a bigger feed (1:2:2 or 1:5:5).'],
        ['Barely rises', 'Too cool. Move it somewhere warmer and feed with lukewarm water.'],
        ['Rises and falls within two hours', 'Too warm or too small a feed. Use a bigger feed or a cooler spot.'],
        ['Too sour', 'Two or three bigger feeds in a row bring it back to mild.'],
        ['A dry crust on top', 'Scrape it off, feed, and cover a little better.'],
      ] },
      { h: 'Bringing back a neglected jar', steps: [
        ['Scrape', 'Pour off any liquid and scrape away the dry or dark top layer.'],
        ['Take from the middle', 'Spoon 10 g from the middle of the jar into a clean jar.'],
        ['Feed big', 'Feed it 1:5:5 twice a day, somewhere warm.'],
        ['Wait', 'Most come back within two to four days. Once it doubles within 8 hours, it is back.'],
      ] },
      { h: 'When to start again', p: ['Throw it out and wash the jar if you see fuzzy mold of any color, or pink, orange or red streaks. Do not scrape it off. Wake your dried spare instead.'] },
    ],
    facts: ['Hooch is alcohol made by hungry yeast. It is harmless.', 'Even a few weeks forgotten in the fridge, most starters revive.'],
  },
]

const storageLessons: Lesson[] = [
  {
    id: 'cooling-and-day-one', title: 'Cooling, and the first day', short: 'Why to wait before cutting, and how to keep the crust on day one.', minutes: 3,
    lead: 'A loaf is still finishing when it leaves the oven. Let it cool, then keep it cut side down and it will be at its best for the first day.',
    blocks: [
      { h: 'Let it cool', p: ['Inside a hot loaf the crumb is still setting and steam is still escaping. Cut it too soon and the inside turns gummy. Give a large loaf at least an hour, better two, on a rack or a board.'] },
      { h: 'Day one', p: ['On the first day a sourdough loaf needs nothing at all. Stand it cut side down on a wooden board and the crust stays crisp while the cut face keeps the crumb from drying.'] },
    ],
    facts: ['A loaf from our pickup is already cool, so it can go straight on the board.'],
  },
  {
    id: 'counter-not-fridge', title: 'Counter, box or bag, never the fridge', short: 'Which keeps the crust, which keeps it soft, and why the fridge stales bread.', minutes: 4,
    lead: 'Bread goes stale because its starch slowly firms back up as it cools and ages, and that happens fastest at fridge temperature. So keep bread on the counter, or in the freezer, and almost never in the fridge.',
    blocks: [
      { h: 'Choosing a home for it', table: [
        ['Cut side down on a board', 'Crisp crust. Best for the first day or two.'],
        ['Paper bag', 'Keeps the crust crisp, dries a little faster. One to two days.'],
        ['Linen or cotton bread bag', 'A good balance of crust and soft crumb. Two to three days.'],
        ['Bread box', 'Holds a little humidity. Three to four days for a sourdough loaf.'],
        ['Plastic bag', 'Keeps it soft but turns the crust leathery and can encourage mold. Better for soft breads.'],
        ['Fridge', 'Stales bread fastest. Avoid, unless your kitchen is very hot and humid.'],
      ] },
      { h: 'Why sourdough keeps', p: ['The acids from the starter slow staling and help keep mold away, so a naturally leavened loaf keeps days longer than one made with packet yeast.'] },
    ],
    facts: ['If you see any mold, throw the whole loaf away. The threads reach further than the spots you can see.'],
  },
  {
    id: 'freezing-and-reviving', title: 'Freezing and bringing it back', short: 'Slice and freeze, toast from frozen, and refresh a whole loaf in the oven.', minutes: 4,
    lead: 'The freezer stops staling almost completely. Freeze what you will not eat in two or three days, and it comes back nearly as good as new.',
    blocks: [
      { h: 'Freezing', steps: [
        ['Slice first', 'Slice the loaf, so you can take out just what you need.'],
        ['Wrap it well', 'Use a freezer bag with the air pressed out, or wrap in foil and then a bag.'],
        ['Label it', 'Write the bread and the date. It keeps well for up to three months.'],
      ] },
      { h: 'Bringing it back', steps: [
        ['Slices', 'Toast straight from frozen.'],
        ['A whole or half loaf', 'Thaw it in its wrapping at room temperature, so the moisture goes back into the bread.'],
        ['Refresh the crust', 'Run the loaf quickly under the tap or splash it with water, then bake at 350°F (175°C) for 10 to 15 minutes. The same trick revives a day-three loaf that has gone firm.'],
      ] },
    ],
    facts: ['Bread frozen on the day it was baked tastes better thawed than bread kept three days on the counter.'],
  },
  {
    id: 'each-of-our-breads', title: 'How long each of ours keeps', short: 'Sourdough, baguette, focaccia, pinwheels and crackers, and what to do with the last of it.', minutes: 4,
    lead: 'Every bake keeps differently. Here is how to keep each one from our rack at its best.',
    blocks: [
      { h: 'From our rack', table: [
        ['Country sourdough', 'Three to four days cut side down or in a linen bag. Freeze the rest sliced.'],
        ['Baguette', 'Best the day you pick it up. A day in a paper bag, then refresh in the oven for 5 minutes, or freeze in halves.'],
        ['Olive oil focaccia', 'One to two days loosely wrapped at room temperature. Warm at 350°F (175°C) for 5 to 8 minutes.'],
        ['Pinwheels', 'Best the same day. The next day, warm for a few minutes in the oven.'],
        ['Crackers', 'Up to two weeks in an airtight tin or jar. If they soften, crisp them at 300°F (150°C) for 5 minutes.'],
      ] },
      { h: 'The last of the loaf', list: ['Croutons: cubes tossed in olive oil and salt, baked until golden.', 'Breadcrumbs: dry slices blitzed, kept in a jar.', 'French toast, bread pudding, panzanella and ribollita all want bread that is a few days old.'] },
    ],
    facts: ['Stale is not spoiled. Firm bread is still good to eat; moldy bread is not.'],
  },
]

export const lessons = lessonsList

/** The four courses of Baker’s Education, in order. Only the first has the check-in, certificate and baby journal. */
export const courses: Course[] = [
  { id: series.id, title: series.name, kicker: series.kicker, short: 'Raise your own sourdough starter from flour and water, from day one to your first loaf.', lede: series.lede,
    about: series.about, learn: series.learn, note: series.note, lessons: lessonsList, checkin: true },
  { id: 'our-ancient-starter', title: 'Making our Ancient Starter', kicker: 'Course 2 · The ancient starter', short: 'How we dry our long-lived starter into flakes, how to wake them, and how to keep a spare.',
    lede: 'Our ancient starter is the long-lived starter behind every loaf we bake, dried into flakes so it can sleep in a jar. Learn how we make it, how to make the same from your own, and how to wake it again.',
    about: ['Drying a starter is how bakers have carried their starters across kitchens and years. It is simple, it needs no special kit, and it means you never have to start from nothing again.'],
    learn: ['Why an old starter is worth keeping', 'How to dry a starter into flakes, step by step', 'How to wake dried flakes, day by day', 'How to keep a spare and pass it on'],
    note: 'Dry slowly at room temperature. Heat above about 95°F (35°C) kills the yeast.', lessons: ancientLessons, checkin: false },
  { id: 'starter-maintenance', title: 'Starter Maintenance', kicker: 'Course 3 · Keeping it going', short: 'Feeding schedules, getting ready to bake, weekly care, and bringing a starter back.',
    lede: 'A grown starter needs only a few minutes a week. This course is the routine: when to feed, how to get it ready to bake, the weekly check, and how to rescue one that has been neglected.',
    about: ['Most starters that fail are not killed, they are forgotten. A simple rhythm that fits your week, and a quick check once a week, keeps one going for years.'],
    learn: ['Counter or fridge, and which feed to use when', 'Getting a fridge starter ready for bake day', 'The five-minute weekly check', 'What the signs mean, and reviving a neglected jar'],
    lessons: maintenanceLessons, checkin: false },
  { id: 'bread-storage', title: 'Bread Storage', kicker: 'Course 4 · Once it is home', short: 'Keep every loaf at its best: the counter, the bread box, the freezer, and why never the fridge.',
    lede: 'Good bread deserves to be eaten at its best. Here is how to keep each of our bakes once you get it home, how to freeze it, and how to bring it back.',
    about: ['Bread does not go off so much as stale: its starch slowly firms up. Where you keep it decides how fast that happens, and the oven can undo most of it.'],
    learn: ['Why to let a loaf cool before you cut it', 'Board, paper, linen, bread box or plastic, and why not the fridge', 'Freezing slices and loaves, and refreshing the crust', 'How long each of our bakes keeps, and uses for the last of it'],
    lessons: storageLessons, checkin: false },
]
/** Every lesson of every course, for routing. */
export const allLessons = courses.flatMap(c => c.lessons)
export const courseOf = (lessonId: string) => courses.find(c => c.lessons.some(l => l.id === lessonId))!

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
