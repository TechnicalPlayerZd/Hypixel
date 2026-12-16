"""Hypixel profile lookup, used to hide recipes the player has not unlocked."""
import json
import urllib.parse
import urllib.request


def _get(url, headers=None):
    request = urllib.request.Request(
        url, headers={"User-Agent": "lyns-flipper", **(headers or {})})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def lookup_uuid(username, api_key):
    name = urllib.parse.quote(username, safe="")
    try:
        player = _get(f"https://playerdb.co/api/player/minecraft/{name}")["data"]["player"]
        uuid = player.get("raw_id") or player.get("id")
    except (OSError, ValueError, KeyError):
        uuid = None
    if not uuid:
        found = _get(f"https://api.hypixel.net/v2/player?name={name}", {"API-Key": api_key})
        uuid = (found.get("player") or {}).get("uuid")
    if not uuid:
        raise ValueError(f'Could not find Minecraft UUID for "{username}"')
    return uuid.replace("-", "")


def load_member(username, api_key, profile_name=None):
    """Return (profile name, member data) for the chosen or selected profile."""
    uuid = lookup_uuid(username, api_key)
    profiles = _get(f"https://api.hypixel.net/v2/skyblock/profiles?uuid={uuid}",
                    {"API-Key": api_key}).get("profiles") or []
    if not profiles:
        raise ValueError(f"No Skyblock profiles found for {username}")

    if profile_name:
        matches = [p for p in profiles
                   if (p.get("cute_name") or "").lower() == profile_name.lower()]
        if not matches:
            names = ", ".join(p.get("cute_name") or "?" for p in profiles)
            raise ValueError(f"No profile '{profile_name}'. Available: {names}")
        chosen = matches[0]
    else:
        chosen = next((p for p in profiles if p.get("selected")), profiles[0])

    members = chosen.get("members") or {}
    member = members.get(uuid) or next(iter(members.values()), None)
    return chosen.get("cute_name") or "Profile", member


def unlock_checker(member, slayer_xp):
    if not member:
        return lambda recipe: True
    tiers = set(member.get("unlocked_coll_tiers") or [])
    collections = member.get("collection") or {}
    slayers = ((member.get("slayer") or {}).get("slayer_quests")
               or member.get("slayer_bosses") or {})

    def is_unlocked(recipe):
        req = recipe.get("requirement")
        if not req:
            return True
        if req.get("type") == "collection":
            if req.get("tier_code") and req["tier_code"] in tiers:
                return True
            cid = req.get("collection_id")
            return bool(cid) and collections.get(cid, 0) >= (req.get("amount_required") or 0)
        if req.get("type") == "slayer":
            kind, level = req.get("slayer_type"), req.get("level")
            data = slayers.get(kind) or {}
            claimed = data.get("claimed_levels") or {}
            if claimed.get(f"level_{level}") or claimed.get(f"level_{level}_special"):
                return True
            xp = data.get("xp")
            return bool(xp) and sum(xp >= n for n in slayer_xp.get(kind, [])) >= level
        return True

    return is_unlocked
