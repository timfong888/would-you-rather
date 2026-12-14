# Future Me: question audit rubric

Category: Future Me 🚀 · Ages 11–17 · `constants/kidsQuestions.ts`, `api/_lib/data.js`

Issue: [#538](https://github.com/timfong888/would-you-rather/issues/538) — "Future Me: audit and replace boring questions"

---

## Five rules

A question passes only if it clears **all five** rules.

| # | Rule | Fail condition |
|---|---|---|
| 1 | **Concrete trade-off** | Either option is vague or abstract; the reader cannot picture what they are actually choosing |
| 2 | **No obvious right answer** | A reasonable 13-year-old cannot argue for both sides; one option is clearly the "correct" or "good" answer |
| 3 | **Teen-relevant stakes** | The scenario concerns things a person aged 11–17 does not think about yet — retirement, managing staff, remote-work policy |
| 4 | **No lecture tone** | The framing steers toward the "good" choice; both options must feel equally valid without a moral thumb on the scale |
| 5 | **No adult-career cliché** | The question re-states a guidance-counselor talking point: follow your passion vs. make money; remote vs. office; college vs. trade school; entrepreneurship vs. corporate job |

---

## Verdict table

9 failing questions were **retired** (original ids deactivated); replacements live on new ids kf-319–327. The table records each retired original and audits every live replacement.

| id | Before | After | Verdict | Rule(s) failed |
|---|---|---|---|---|
| kf-271 | Know exactly what you want to be at 12 / Try ten different jobs before you are 25 | — | **PASS** | — |
| kf-83 | Be a detective who solves mysteries / Be a scientist who cures diseases | — | **PASS** | — |
| kf-272 | Be an expert at one thing / Be pretty good at ten things | — | **PASS** | — |
| kf-278 | Live in a big, busy city / Live in a small town where everyone waves | — | **PASS** | — |
| kf-282 | Have a job that pays a lot but feels boring / Have a job that pays less but you love | — *(retired; replaced by kf-319)* | **RETIRED** | 5 — passion vs. money cliché |
| kf-71 | Write a book that everyone reads / Make a movie that everyone watches | — | **PASS** | — |
| kf-68 | Invent a new sport / Invent a new flavor of ice cream | — | **PASS** | — |
| kf-81 | Win a spelling bee / Win a science fair | — | **PASS** | — |
| kf-273 | Run your own business / Work on a great team at a company you believe in | — *(retired; replaced by kf-320)* | **RETIRED** | 5 — entrepreneurship vs. employee cliché |
| kf-274 | Be famous for one big thing you made / Be known for lots of small kind things | — *(retired; replaced by kf-321)* | **RETIRED** | 2, 4 — "small kind things" steers toward the morally correct answer; lecture tone |
| kf-275 | Work from anywhere in the world / Work in the same place near the people you love | — *(retired; replaced by kf-322)* | **RETIRED** | 3, 5 — remote-work cliché; low teen stakes |
| kf-276 | Learn to code and build apps / Learn to cook and open a restaurant | — | **PASS** | — |
| kf-277 | Go to college in a faraway city / Start learning on the job as soon as you can | — *(retired; replaced by kf-323)* | **RETIRED** | 5 — college vs. work cliché |
| kf-279 | Travel the world for a year after school / Start a project you love right after school | — | **PASS** | — |
| kf-280 | Invent something that changes how people live / Write something that changes how people think | — | **PASS** | — |
| kf-281 | Be the star of a small team / Be a role player on a championship team | — | **PASS** | — |
| kf-283 | Teach people what you know / Learn from the best people in the world | — | **PASS** | — |
| kf-284 | Design a video game / Direct a short film | — | **PASS** | — |
| kf-285 | Take care of animals as a career / Take care of the planet as a career | — | **PASS** | — |
| kf-286 | Wake up early and get things done / Stay up late and be creative | — | **PASS** | — |
| kf-287 | Speak in front of a thousand people / Write something a thousand people read | — | **PASS** | — |
| kf-288 | Explore the deep ocean / Explore outer space | — | **PASS** | — |
| kf-289 | Learn from your own mistakes / Learn from other people's stories | — | **PASS** | — |
| kf-290 | Be the leader of a team / Be the person with the best idea on a team | — | **PASS** | — |
| kf-291 | Have a mentor who is tough but fair / Have a mentor who is gentle and encouraging | — *(retired; replaced by kf-324)* | **RETIRED** | 3, 5 — mentor styles are adult career-development concepts; teens have coaches, not mentors |
| kf-292 | Try everything once / Stick with one thing for years | — | **PASS** | — |
| kf-293 | Have lots of free time / Have lots of exciting plans | — | **PASS** | — |
| kf-294 | Plan every year in advance / Decide what to do as you go | — | **PASS** | — |
| kf-295 | Build a treehouse village for kids / Build a robot that helps out at school | — | **PASS** | — |
| kf-296 | Win a big award for something you made / Help the people you care about every single day | — *(retired; replaced by kf-325)* | **RETIRED** | 2, 4, 5 — "help the people you care about" is the obvious moral answer; lecture tone; fame-vs-family cliché |
| kf-312 | Know exactly what your dream job is by age 20 / Find your dream job after trying lots of things by age 40 | — *(retired; replaced by kf-326)* | **RETIRED** | 3, 5 — "age 40" is too distant; "dream job" is an adult career-counselor frame |
| kf-313 | Have a job where you travel the world / Have a job where you build something that lasts forever | — | **PASS** | — |
| kf-314 | Be the youngest person ever to do something great / Be known as the absolute best at what you do | — | **PASS** | — |
| kf-315 | Lead a team of one hundred people someday / Mentor five people who each change the world | — *(retired; replaced by kf-327)* | **RETIRED** | 3, 5 — leading 100 and mentoring are corporate/adult concepts |
| kf-316 | Have a career where you teach others every day / Have a career where you discover something new every day | — | **PASS** | — |
| kf-319 | — *(new; replaces kf-282)* | Go viral once and have everyone know your name / Make something small that people use every day for years | **PASS** | — |
| kf-320 | — *(new; replaces kf-273)* | Build something from nothing that might fail / Join something already great and help make it even better | **PASS** | — |
| kf-321 | — *(new; replaces kf-274)* | Be famous for one huge thing nobody saw coming / Be known in your town as someone who always shows up | **PASS** | — |
| kf-322 | — *(new; replaces kf-275)* | Have a hundred friends from around the world you only ever see on a screen / Have five close friends who live near you and know everything about you | **PASS** | — |
| kf-323 | — *(new; replaces kf-277)* | Be 16 and already doing the thing you love as a job / Be 16 and still figuring out what the thing you love even is | **PASS** | — |
| kf-324 | — *(new; replaces kf-291)* | Have a coach who pushes you so hard you sometimes want to quit / Have a coach who always believes in you no matter how you do | **PASS** | — |
| kf-325 | — *(new; replaces kf-296)* | Have one moment that gets you a million views / Do something every day your closest friends still talk about years later | **PASS** | — |
| kf-326 | — *(new; replaces kf-312)* | Know your one big passion at 15 and go all in / Still be discovering new things you love at 30 | **PASS** | — |
| kf-327 | — *(new; replaces kf-315)* | Have a thousand people following your ideas online / Have ten people who would do anything for you | **PASS** | — |

**Summary:** 35 PASS · 9 RETIRED (replaced by kf-319–327)

---

## Applying this rubric to future questions

Before adding any question to Future Me:

1. Read both options aloud as a 13-year-old. Would you actually argue about it?
2. Ask: does either option feel like the "right" thing to say in a school presentation? If yes → Rule 2 or 4 failure.
3. Ask: could this come from a career-day handout? If yes → Rule 5 failure.
4. Ask: does this make sense to someone who does not yet have a job or pay rent? If not → Rule 3 failure.
