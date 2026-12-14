"""Verify the NFL scoreboard gate for scheduled dashboard refreshes."""

import io
import json
from datetime import datetime, timedelta, timezone
from unittest import TestCase
from unittest.mock import patch

from scripts import dashboard_refresh_gate

KICKOFF = datetime(2026, 12, 12, 1, 15, tzinfo=timezone.utc)


class TestDashboardRefreshGate(TestCase):
    """Cover game-time buffers and the scoreboard scoreboard errors."""

    def test_in_refresh_window(self):
        """Include buffers and extended live games for regular and postseason play."""
        cases = [
            (-31, "pre", 2, False),
            (-31, "in", 2, False),
            (-30, "pre", 2, True),
            (0, "in", 2, True),
            (300, "post", 2, True),
            (301, "post", 2, False),
            (360, "in", 2, True),
            (-15, "pre", 3, True),
            (0, "in", 1, False),
        ]
        for minutes, state, season_type, expected in cases:
            with self.subTest(minutes=minutes, state=state, season_type=season_type):
                event = {
                    "date": KICKOFF.isoformat(),
                    "season": {"type": season_type},
                    "status": {"type": {"state": state}},
                }
                now = KICKOFF + timedelta(minutes=minutes)
                self.assertEqual(dashboard_refresh_gate.in_refresh_window(event, now), expected)

    def test_active_across_utc_midnight(self):
        """Use the previous UTC day's kickoff during its postgame buffer."""
        kickoff = datetime(2026, 12, 12, 23, 15, tzinfo=timezone.utc)
        now = kickoff + timedelta(hours=4)
        event = {
            "date": kickoff.isoformat(),
            "season": {"type": 2},
            "status": {"type": {"state": "post"}},
        }
        with patch.object(
            dashboard_refresh_gate,
            "urlopen",
            side_effect=[
                io.StringIO(json.dumps({"events": []})),
                io.StringIO(json.dumps({"events": [event]})),
            ],
        ) as request:
            self.assertTrue(dashboard_refresh_gate.active(now))
        self.assertIn("dates=20261213&", request.call_args_list[0].args[0])
        self.assertIn("dates=20261212&", request.call_args_list[1].args[0])

    def test_active_before_next_utc_day_kickoff(self):
        """Include the next UTC day when its game is within the pregame buffer."""
        kickoff = datetime(2026, 12, 13, 0, 10, tzinfo=timezone.utc)
        now = kickoff - timedelta(minutes=20)
        event = {
            "date": kickoff.isoformat(),
            "season": {"type": 2},
            "status": {"type": {"state": "pre"}},
        }
        with patch.object(
            dashboard_refresh_gate,
            "urlopen",
            side_effect=[
                io.StringIO(json.dumps({"events": []})),
                io.StringIO(json.dumps({"events": []})),
                io.StringIO(json.dumps({"events": [event]})),
            ],
        ) as request:
            self.assertTrue(dashboard_refresh_gate.active(now))
        self.assertIn("dates=20261213&", request.call_args_list[2].args[0])

    def test_off_day_skips_refresh(self):
        """Skip Sleeper and Pages when both scoreboards contain no games."""
        with patch.object(
            dashboard_refresh_gate,
            "urlopen",
            side_effect=[io.StringIO('{"events": []}'), io.StringIO('{"events": []}')],
        ):
            self.assertFalse(dashboard_refresh_gate.active(KICKOFF))

    def test_scoreboard_failure_stops_refresh(self):
        """Fail visibly when no scoreboard can confirm a game window."""
        with patch.object(dashboard_refresh_gate, "urlopen", side_effect=TimeoutError):
            with self.assertRaisesRegex(RuntimeError, "Cannot verify NFL game window"):
                dashboard_refresh_gate.active(KICKOFF)
