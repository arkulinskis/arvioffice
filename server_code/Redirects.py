"""The redirector: arvioffice.com/<key> or /<alias> -> the app's address (302, counted per day).

An app's address is https://<sub>.arvioffice.com/, or its own domain for the seven that kept one (prepsto.com, ...).
The default is "subdomain" (all certificates work since 2026-12-18); an admin can switch to the apps' .anvil.app
addresses in Admin -> Apps ("anvil").
Own-domain apps always go to their domain. Keys, aliases, subdomains and domains match client_code/catalog.py (tested).
"""
import datetime as dt

import anvil
import anvil.server
from anvil.tables import app_tables

from . import common as C

DOMAIN = "arvioffice.com"
# key: (alias, name, subdomain or None, own domain or None, the app's .anvil.app address or None)
APPS = {
    "planplate": ("restaurant", "PlanPlate", None, "planplate.com", None),
    "arvistay": ("hotel", "ArviStay", None, "arvistay.com", None),
    "healthbooker": ("yoga", "ArviBook", None, "arvibook.com", None),
    "goodlandlord": ("rent", "Good Landlord", "goodlandlord", None, "https://good-landlord.anvil.app"),
    "hr": ("people", "HR Platform", "hr", None, "https://hr-platform.anvil.app"),
    "autoagile": ("agile", "AutoAgile", "autoagile", None, "https://autoagile.anvil.app"),
    "fillfox": ("forms", "Fillfox", "fillfox", None, "https://fillfox.anvil.app"),
    "sheetsmith": ("excel", "Sheetsmith", "sheetsmith", None, "https://sheetsmith.anvil.app"),
    "prepsto": ("feedback", "Prepsto", None, "prepsto.com", None),
    "clearstone": ("compliance", "Clearstone", None, "appclearstone.com", None),
    "vitalrpa": ("uptime", "VitalRPA", None, "vitalrpa.com", None),
    "robointern": ("models", "RoboIntern", None, "robointern.com", None),
    "ml": ("demos", "ML Showcase", "ml", None, "https://mlshowcase.anvil.app"),
    "tickerdesk": ("markets", "Ticker Desk", "tickerdesk", None, "https://tickerdesk.anvil.app"),
}
MODES = ("subdomain", "anvil")


def mode():
    m = C.get_setting("redirect_mode", "subdomain")
    return m if m in MODES else "subdomain"


def target(key, how=None):
    alias, name, sub, home, anvil_url = APPS[key]
    if home:
        return "https://%s/" % home
    if (how or mode()) == "anvil" and anvil_url:
        return anvil_url + "/"
    return "https://%s.%s/" % (sub, DOMAIN)


def count(key, day=None):
    day = day or C.now().date()
    r = app_tables.clicks.get(app=key, day=day)
    if r is None:
        app_tables.clicks.add_row(app=key, day=day, n=1)
    else:
        r["n"] = (r["n"] or 0) + 1


def go(key):
    """The redirect response for one app (counting never blocks the visitor)."""
    try:
        count(key)
    except Exception as e:  # noqa: BLE001 (a missing table before the schema is accepted)
        print("count failed for %s: %s" % (key, e))
    return anvil.server.HttpResponse(302, "", headers={"Location": target(key), "Cache-Control": "no-store"})


def _handler(key):
    def handler(**kw):
        return go(key)
    handler.__name__ = "go_" + key
    return handler


_route = getattr(anvil.server, "route", None)
if _route is not None:
    for _key, (_alias, _name, _sub, _home, _url) in APPS.items():
        _route("/" + _key)(_handler(_key))
        _route("/" + _alias)(_handler(_key))


@anvil.server.callable(require_user=True)
def admin_apps():
    """Per app: visits in the last 30 days and all time, where the hub sends people now."""
    C.require_admin()
    since = C.now().date() - dt.timedelta(days=29)
    month, total = {}, {}
    for r in app_tables.clicks.search():
        k = r["app"]
        total[k] = total.get(k, 0) + (r["n"] or 0)
        if r["day"] and r["day"] >= since:
            month[k] = month.get(k, 0) + (r["n"] or 0)
    how = mode()
    rows = [{"key": k, "name": name, "alias": alias, "month": month.get(k, 0), "total": total.get(k, 0),
             "target": target(k, how).rstrip("/").replace("https://", "")}
            for k, (alias, name, sub, home, url) in APPS.items()]
    return {"mode": how, "apps": rows, "month": sum(month.values()), "total": sum(total.values())}


@anvil.server.callable(require_user=True)
def set_redirect_mode(how):
    C.require_admin()
    if how not in MODES:
        return C.fail("Choose subdomains or .anvil.app addresses.")
    C.set_setting("redirect_mode", how)
    return C.ok(mode=how)


def month_visits():
    since = C.now().date() - dt.timedelta(days=29)
    return sum((r["n"] or 0) for r in app_tables.clicks.search() if r["day"] and r["day"] >= since)
