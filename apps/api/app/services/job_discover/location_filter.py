"""Location filtering for job discovery scrapers (US default, optional Japan target)."""

from __future__ import annotations

import os
import re

# ── US-only location filter ─────────────────────────────────────────────────

US_STATES_ABBR: set[str] = {
    "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
    "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
    "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
    "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
    "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
}

_US_PAT = re.compile(
    r"\b(?:united\s+states|usa|u\.s\.a\.?|u\.s\.)\b", re.IGNORECASE
)
_STATE_NAMES_PAT = re.compile(
    r"\b(?:alabama|alaska|arizona|arkansas|california|colorado|connecticut|"
    r"delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|"
    r"kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|"
    r"mississippi|missouri|montana|nebraska|nevada|new\s+hampshire|"
    r"new\s+jersey|new\s+mexico|new\s+york|north\s+carolina|north\s+dakota|"
    r"ohio|oklahoma|oregon|pennsylvania|rhode\s+island|south\s+carolina|"
    r"south\s+dakota|tennessee|texas|utah|vermont|virginia|washington|"
    r"west\s+virginia|wisconsin|wyoming|district\s+of\s+columbia)\b",
    re.IGNORECASE,
)
_FOREIGN_PAT = re.compile(
    r"\b(?:canada|uk|united\s+kingdom|india|germany|france|japan|australia|"
    r"singapore|ireland|netherlands|brazil|mexico|china|hong\s+kong|taiwan|"
    r"south\s+korea|israel|sweden|switzerland|spain|italy|poland|czech|"
    r"austria|belgium|denmark|norway|finland|portugal|london|toronto|"
    r"vancouver|berlin|munich|paris|dublin|amsterdam|tokyo|sydney|"
    r"melbourne|bangalore|hyderabad|tel\s+aviv|stockholm|zurich|madrid|"
    r"warsaw|prague|vienna|brussels|copenhagen|oslo|helsinki|lisbon|"
    r"mumbai|pune|delhi|chennai|gurgaon|noida|ontario|british\s+columbia|"
    r"quebec|alberta|manila|bangkok|jakarta|buenos\s+aires|bogot[aá]|"
    r"s[aã]o\s+paulo|shanghai|beijing|shenzhen)\b",
    re.IGNORECASE,
)


def is_us_location(location: str) -> bool:
    """Check if a location string appears to be in the United States.

    Returns True for US locations, Remote (without foreign qualifier),
    and unknown/empty locations (benefit of the doubt).
    """
    if not location or not location.strip():
        return True  # Unknown → include
    loc = location.strip()
    if _US_PAT.search(loc):
        return True
    if _STATE_NAMES_PAT.search(loc):
        return True
    # Check for 2-letter state abbreviations in comma/pipe-separated parts
    parts = [p.strip() for p in loc.replace("|", ",").split(",")]
    for part in parts:
        if part.upper() in US_STATES_ABBR:
            return True
    # "Remote" without a foreign country → include
    if re.search(r"\bremote\b", loc, re.IGNORECASE) and not _FOREIGN_PAT.search(loc):
        return True
    # Explicitly foreign → exclude
    if _FOREIGN_PAT.search(loc):
        return False
    return True  # Can't determine → include


# ── Japan target location filter ────────────────────────────────────────────

_JAPAN_PAT = re.compile(
    r"\b(?:japan|tokyo|osaka|kyoto|yokohama|fukuoka|nagoya|sapporo|"
    r"shibuya|shinjuku|roppongi|minato|chiyoda|meguro|shinagawa|"
    r"kobe|sendai|kanagawa|saitama|chiba|"
    r"aichi|hokkaido|hyogo|okinawa|tsukuba|hiroshima|shizuoka|nagano)\b",
    re.IGNORECASE,
)
_JAPAN_KANJI_PAT = re.compile(
    r"日本|東京|大阪|京都|横浜|福岡|名古屋|渋谷|新宿|"
    r"札幌|北海道|愛知|神奈川|千葉|埼玉|神戸|仙台|広島|沖縄|静岡|長野|"
    r"港区|千代田区|品川区|目黒区|中央区"
)
_JAPAN_CODE_PAT = re.compile(r"(?:^|[\s,|(/-])JP(?:$|[\s,|)/-])")


def get_target_country() -> str:
    """Active target country from CAREEROS_TARGET_COUNTRY (defaults to 'us')."""
    return (os.environ.get("CAREEROS_TARGET_COUNTRY") or "us").strip().lower() or "us"


def is_japan_location(location: str) -> bool:
    """Check if a location string explicitly names Japan or a Japanese city/code.

    Generic/empty or bare 'Remote' strings return False so US/global postings do
    not flood a Japan-only run.
    """
    if not location or not str(location).strip():
        return False
    loc = str(location).strip()
    return bool(
        _JAPAN_PAT.search(loc)
        or _JAPAN_KANJI_PAT.search(loc)
        or _JAPAN_CODE_PAT.search(loc)
    )


def is_target_location(location: str) -> bool:
    """Match a location string against the configured target country."""
    if get_target_country() == "japan":
        return is_japan_location(location)
    return is_us_location(location)
