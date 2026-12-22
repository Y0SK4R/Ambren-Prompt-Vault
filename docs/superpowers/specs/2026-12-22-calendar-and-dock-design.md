# 1.9: calendar, dock and speed

**Why.** The app should invite you back when you forget it, and the dock should be out of the way when you don't need it.

## Calendar
- The library has `days`: `{ 'YYYY-MM-DD': [copied, written, saved, organized] }` in local time (`src/shared/days.js`). Libraries without it get one from the dates of their items, once. Imports keep the days of both.
- Only things you do count. Opening the app doesn't, because it can start with Windows. A prompt counts as written once a day.
- The home screen shows the last seven days and this week's totals. Scrolling over them, or "See full calendar", unfolds all months. It doesn't unfold when the page scrolled it under the mouse.
- The words invite and never scold: an unused today doesn't end a row of days.

## Dock
- After a while (5 seconds; 3 to 30, only while typing, or never) or when you type, it shrinks to a bubble, hops and drops away. Moving, clicking or scrolling the mouse brings it back the same way, and so does a pause of 4 seconds in typing. On a side it goes towards that side.
- It stays while the mouse is on it, while a menu or Settings is open, and for messages, search, blanks and voice.
- Icons and names keep at least 5 pixels from the edge of their bubble, also when they grow.
- Size, names on or off. It gets smaller by itself where it doesn't fit.

## Home
- `settings.home` has the parts in order, each with a size and whether it's shown. Continue Writing opens the exact spot (`settings.lastWrite`). The prompt of the day comes from your own library.

## Lighter
- Lists only have the rows near what you see. All rows of one kind are equally high, so their places are worked out, not measured.
- In the tray, WebView2 is asked to use less memory. It isn't suspended, because the page saves and looks after prompts in their own windows.
- On battery (can be turned off): no see-through glass and no seasonal looks.
- Pure black is a switch next to Appearance, so it works with every theme.
