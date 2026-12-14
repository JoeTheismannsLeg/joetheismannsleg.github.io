"""Gate scheduled dashboard builds without contacting Sleeper."""

import json
import os
from datetime import datetime, timedelta, timezone
from urllib.request import urlopen

BEFORE_KICKOFF = timedelta(minutes=30)
AFTER_KICKOFF = timedelta(hours=5)
NFL_SEASON_TYPES = {2, 3}


def in_refresh_window(event, now):
    """Keep polling from pregame through the scoring correction window."""
    if event.get("season", {}).get("type") not in NFL_SEASON_TYPES:
        return False
    status = event["status"]["type"]
    if status.get("name") in {"STATUS_CANCELED", "STATUS_POSTPONED"}:
        return False
    start = datetime.fromisoformat(event["date"].replace("Z", "+00:00"))
    return (status["state"] == "in" and start <= now) or (
        start - BEFORE_KICKOFF <= now <= start + AFTER_KICKOFF
    )


def active(now=None):
    """Check daily scoreboards for games overlapping the buffered refresh window."""
    now = now or datetime.now(timezone.utc)
    dates = dict.fromkeys(
        (now.date(), (now - timedelta(days=1)).date(), (now + BEFORE_KICKOFF).date())
    )
    failures = []
    for day in dates:
        url = (
            "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard"
            f"?dates={day:%Y%m%d}&limit=100"
        )
        try:
            with urlopen(url, timeout=20) as response:
                events = json.load(response)["events"]
            if any(in_refresh_window(event, now) for event in events):
                return True
        except (OSError, ValueError, KeyError, TypeError) as error:
            failures.append((day, error))
    if failures:
        failed_dates = ", ".join(str(day) for day, _ in failures)
        raise RuntimeError(f"Cannot verify NFL game window for {failed_dates}") from failures[0][1]
    return False


if __name__ == "__main__":
    refresh = (
        os.environ.get("EVENT") != "schedule"
        or os.environ.get("SCHEDULE") == "17 14 * * 3"
        or active()
    )
    print(f"refresh={str(refresh).lower()}")
