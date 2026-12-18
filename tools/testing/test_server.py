"""Server tests against the strict mock of Anvil (tools/testing/mock).

    python tools/testing/test_server.py          -> prints ALL OK, or the first failure

call(name, ...) runs a server function the way the browser does: by name, with require_user enforced,
and the reply must be JSON (a datetime or a row in a reply fails here, like it would break the page).
Add tests for every new server function: the happy path, bad input, and someone who isn't allowed.
"""
import datetime as dt
import importlib
import json
import os
import pathlib
import shutil
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
_tmp = pathlib.Path(tempfile.mkdtemp())
shutil.copytree(PROJECT / "server_code", _tmp / "app")
(_tmp / "app" / "__init__.py").write_text("")
os.environ["ANVIL_APP_YAML"] = str(PROJECT / "anvil.yaml")  # the mock's tables follow the app's own schema
sys.path[:0] = [str(HERE / "mock"), str(_tmp)]
import anvil.server  # noqa: E402
import anvil.users  # noqa: E402
import anvil.secrets  # noqa: E402
anvil.secrets.SECRETS["admin_emails"] = "admin@example.com"  # the App Secret, faked
from anvil.tables import app_tables as T  # noqa: E402

M = {p.stem: importlib.import_module("app." + p.stem) for p in sorted((PROJECT / "server_code").glob("*.py"))}
now = dt.datetime.now(dt.timezone.utc)


def call(name, *args):
    r = anvil.server.call(name, *args)
    json.dumps(r)  # strict: must be JSON-able
    return r


def as_user(row):
    anvil.users.CURRENT[0] = row
    anvil.server.session.use(row.get_id() if row is not None else None)


def denied(name, *args):
    try:
        call(name, *args)
    except anvil.server.PermissionDenied:
        return True
    return False


def ok(r, msg=""):
    assert isinstance(r, dict) and r.get("ok"), (msg, r)
    return r


def bad(r, msg=""):
    assert isinstance(r, dict) and r.get("ok") is False and r.get("error"), (msg, r)
    return r


def person(email, name=None, **kw):
    return T.users.add_row(email=email, enabled=True, signed_up=now, display_name=name, **kw)


# ---------------------------------------------------------------------------------- accounts
admin = person("admin@example.com", "The Admin")
ana = person("ana@example.com", "Ana")
bob = person("bob@example.com")

as_user(None)
assert call("get_me") is None
assert denied("update_profile", "X")
as_user(admin)
assert call("get_me")["is_admin"] is True, "ADMIN_EMAILS become admins on first sign-in"
as_user(ana)
me = call("get_me")
assert me["name"] == "Ana" and me["is_admin"] is False
assert ana["last_seen"] is not None
as_user(bob)
assert call("get_me")["name"] == "Bob", "a name comes from the email when none is set"
bad(call("update_profile", " x "))
assert ok(call("update_profile", "  Bob   Stone "))["me"]["name"] == "Bob Stone"

# ---------------------------------------------------------------------------------- feedback
as_user(None)
bad(call("submit_feedback", "bug", "hi"))
ok(call("submit_feedback", "bug", "The button is broken", "guest@example.com", {"page": "#home", "evil": "x" * 9999}))
fb = T.feedback.search()[0]
assert fb["name"] == "Guest" and fb["email"] == "guest@example.com" and "evil" not in fb["context"] and fb["status"] == "new"
for i in range(4):
    ok(call("submit_feedback", "idea", "Idea number %d" % i))
bad(call("submit_feedback", "idea", "One too many this hour"), "rate limit")
as_user(ana)
ok(call("submit_feedback", "nonsense-kind", "Signed-in feedback"))
assert T.feedback.get(message="Signed-in feedback")["kind"] == "other"
assert denied("list_feedback")
as_user(admin)
lst = call("list_feedback")
assert lst["counts"]["new"] == 6 and len(lst["items"]) == 6
fid = lst["items"][0]["id"]
ok(call("set_feedback_status", fid, "done", "Fixed it"))
assert call("list_feedback", "done")["items"][0]["note"] == "Fixed it"
bad(call("set_feedback_status", fid, "weird"))
bad(call("set_feedback_status", "nope", "done"))
ok(call("delete_feedback", fid))
assert len(call("list_feedback")["items"]) == 5

# ---------------------------------------------------------------------------------- admin
as_user(ana)
for fn, args in [("admin_overview", ()), ("list_users", ()), ("set_admin", (bob.get_id(), True)), ("demo_load", ()), ("demo_remove", ())]:
    assert denied(fn, *args), fn
as_user(admin)
ov = call("admin_overview")
assert ov["users"] == 3 and ov["admins"] == 1 and ov["feedback_new"] == 5
assert len(call("list_users")["users"]) == 3 and len(call("list_users", "bob")["users"]) == 1
ok(call("set_admin", bob.get_id(), True))
assert bob["is_admin"] is True
bad(call("set_admin", admin.get_id(), False), "can't remove your own admin")
ok(call("set_enabled", bob.get_id(), False))
assert bob["enabled"] is False
bad(call("set_enabled", admin.get_id(), False))
ok(call("set_enabled", bob.get_id(), True))
ok(call("set_admin", bob.get_id(), False))
assert bob["is_admin"] is False

# ---------------------------------------------------------------------------------- demo data
as_user(admin)
ok(call("demo_load"))
ok(call("demo_load"))
assert len(T.users.search(is_demo=True)) == len(M["DemoData"].DEMO_USERS), "reloading replaces the demo instead of doubling it"
ok(call("demo_remove"))
assert M["DemoData"].state() == "removed" and not T.users.search(is_demo=True)

# ---------------------------------------------------------------------------------- the redirector
R = M["Redirects"]
ENDPOINTS = anvil.server.ENDPOINTS
# the server's keys/aliases match the client's catalogue (client_code/catalog.py)
_cat = {}
exec(compile((PROJECT / "client_code" / "catalog.py").read_text(encoding="utf-8"), "catalog", "exec"), _cat)
assert [a["key"] for a in _cat["APPS"]] == list(R.APPS), "catalog.py and Redirects.py list the same apps, same order"
assert all(R.APPS[a["key"]][0] == a["alias"] and R.APPS[a["key"]][1] == a["name"] and R.APPS[a["key"]][2] == a["sub"]
           and R.APPS[a["key"]][3] == a["home"] for a in _cat["APPS"]), "same alias, name, subdomain and own domain on both sides"
assert len(set(R.APPS) | {v[0] for v in R.APPS.values()}) == 2 * len(R.APPS), "keys and aliases are all different"
assert all(bool(home) != bool(sub) and bool(sub) == bool(url) for _, _, sub, home, url in R.APPS.values()), \
    "an app has an own domain, or a subdomain plus its .anvil.app address"
for key, (alias, name, sub, home, url) in R.APPS.items():
    for path in ("/" + key, "/" + alias):
        assert path in ENDPOINTS, path
# default: the subdomains (all certificates work since 2026-12-18)
r = ENDPOINTS["/fillfox"]()
assert r.status == 302 and r.headers["Location"] == "https://fillfox.arvioffice.com/", "default mode is the subdomain"
r = ENDPOINTS["/people"]()
assert r.headers["Location"] == "https://hr.arvioffice.com/", "aliases go to the same place"
assert ENDPOINTS["/restaurant"]().headers["Location"] == "https://planplate.com/", "own-domain apps go to their domain"
assert T.clicks.get(app="fillfox")["n"] == 1 and T.clicks.get(app="hr")["n"] == 1
ENDPOINTS["/forms"]()
assert T.clicks.get(app="fillfox")["n"] == 2 and len(T.clicks.search()) == 3, "one row per app per day"
R.count("fillfox", now.date() - dt.timedelta(days=40))
as_user(ana)
assert denied("admin_apps") and denied("set_redirect_mode", "subdomain")
as_user(admin)
d = call("admin_apps")
assert d["mode"] == "subdomain" and d["month"] == 4 and d["total"] == 5
row = [a for a in d["apps"] if a["key"] == "fillfox"][0]
assert row["month"] == 2 and row["total"] == 3 and row["target"] == "fillfox.arvioffice.com"
bad(call("set_redirect_mode", "elsewhere"))
ok(call("set_redirect_mode", "anvil"))
assert ENDPOINTS["/people"]().headers["Location"] == "https://hr-platform.anvil.app/", "anvil mode uses the .anvil.app address"
ok(call("set_redirect_mode", "subdomain"))
assert ENDPOINTS["/people"]().headers["Location"] == "https://hr.arvioffice.com/", "subdomain mode uses <sub>.arvioffice.com"
assert ENDPOINTS["/demos"]().headers["Location"] == "https://ml.arvioffice.com/"
assert ENDPOINTS["/feedback"]().headers["Location"] == "https://prepsto.com/", "own domains ignore the mode"
assert call("admin_overview")["visits"] == 8
ok(call("set_redirect_mode", "subdomain"))
assert ENDPOINTS["/sheetsmith"]().headers["Location"] == "https://sheetsmith.arvioffice.com/"
assert ENDPOINTS["/yoga"]().headers["Location"] == "https://arvibook.com/", "ArviBook keeps its own domain"
assert ENDPOINTS["/markets"]().headers["Location"] == "https://tickerdesk.arvioffice.com/"

# ---------------------------------------------------------------------------------- Privacy & Terms
if "legal_server" in M:
    as_user(ana)
    st = call("legal_state")
    assert st["signedIn"] and st["accepted_version"] is None
    ok(call("legal_accept", st["version"], "signup"))
    assert ana["legal_source"] == "signup" and call("legal_state")["accepted_version"] == st["version"]

# ---------------------------------------------------------------------------------- schema check (App Board): names only, never data
r = anvil.server.ENDPOINTS["/schema-check"](tables="users, clicks,no_such_table")
json.dumps(r)
assert "email" in r["tables"]["users"] and "app" in r["tables"]["clicks"] and r["tables"]["no_such_table"] is None, r

# ---------------------------------------------------------------------------------- every callable is covered by a permission check
# A callable that changes data without require_user / a C.require_* check is a security hole. List the public ones here.
PUBLIC = {"log_client_error", "get_me", "session_ping", "submit_feedback", "legal_state", "legal_accept", "lifetime_status", "lifetime_confirm", "subscription_status", "subscription_confirm", "items_status", "items_checkout", "items_confirm"}
for name, (f, need) in sorted(anvil.server.CALLABLES.items()):
    if name in PUBLIC:
        continue
    assert need, "%s is callable by anyone: add require_user=True (or list it in PUBLIC in test_server.py)" % name

print("ALL OK (%d server functions)" % len(anvil.server.CALLABLES))
