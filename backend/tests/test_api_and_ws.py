from datetime import timedelta

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.core.time import utcnow
from app.models import Message


def _register(client: TestClient, username: str, name: str, password: str = "secretpass123") -> dict:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "name": name,
            "username": username,
            "phone": f"+1555{abs(hash(username)) % 1000000:06d}",
            "email": f"{username}@example.com",
            "password": password,
        },
    )
    assert res.status_code == 200, res.text
    return res.json()


def _headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_auth_lifecycle(client: TestClient) -> None:
    alice = _register(client, "alice.one", "Alice One")
    assert "passwordHash" not in alice["user"]
    assert alice["user"]["username"] == "alice.one"
    assert alice["user"]["email"] == "alice.one@example.com"

    # Duplicate username blocked
    dup = client.post(
        "/api/v1/auth/register",
        json={"name": "Alice Dup", "username": "alice.one", "password": "secretpass123"},
    )
    assert dup.status_code == 409

    # Wrong password
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"username": "alice.one", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Valid login
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "alice.one", "password": "secretpass123"},
    )
    assert login.status_code == 200
    tokens = login.json()

    # Protected endpoint requires valid token
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers=_headers("not-a-jwt")).status_code == 401
    assert client.get("/api/v1/auth/me", headers=_headers(tokens["accessToken"])).status_code == 200

    # Dev OTP verify
    assert client.post("/api/v1/auth/verify", json={"code": "000000"}, headers=_headers(tokens["accessToken"])).status_code == 400
    assert client.post("/api/v1/auth/verify", json={"code": "123456"}, headers=_headers(tokens["accessToken"])).status_code == 200

    # Profile + preferences update
    patched = client.patch(
        "/api/v1/users/me",
        json={"name": "Alice Updated", "bio": "Privacy matters"},
        headers=_headers(tokens["accessToken"]),
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Alice Updated"
    assert patched.json()["bio"] == "Privacy matters"

    prefs = client.patch(
        "/api/v1/users/me/preferences",
        json={"theme": "dark", "readReceiptsEnabled": False},
        headers=_headers(tokens["accessToken"]),
    )
    assert prefs.status_code == 200
    assert prefs.json()["theme"] == "dark"
    assert prefs.json()["readReceiptsEnabled"] is False

    # Refresh token rotation
    refreshed = client.post("/api/v1/auth/refresh", json={"refreshToken": tokens["refreshToken"]})
    assert refreshed.status_code == 200
    new_tokens = refreshed.json()
    # Reusing rotated refresh token fails
    reused = client.post("/api/v1/auth/refresh", json={"refreshToken": tokens["refreshToken"]})
    assert reused.status_code == 401

    # Logout revokes refresh tokens
    logout = client.post("/api/v1/auth/logout", headers=_headers(new_tokens["accessToken"]))
    assert logout.status_code == 200
    after_logout = client.post("/api/v1/auth/refresh", json={"refreshToken": new_tokens["refreshToken"]})
    assert after_logout.status_code == 401


def test_users_search_and_contacts(client: TestClient) -> None:
    alice = _register(client, "alice.two", "Alice Two")
    bob = _register(client, "bob.two", "Bob Two")
    ah = _headers(alice["accessToken"])

    # Search finds Bob, excludes Alice, hides Bob's private email/phone
    results = client.get("/api/v1/users/search?q=two", headers=ah)
    assert results.status_code == 200
    data = results.json()
    assert len(data) == 1
    assert data[0]["id"] == bob["user"]["id"]
    assert data[0]["email"] is None
    assert data[0]["phone"] == ""

    # Self-contact prevented
    self_res = client.post("/api/v1/contacts", json={"username": "alice.two"}, headers=ah)
    assert self_res.status_code == 400

    # Add contact
    added = client.post("/api/v1/contacts", json={"username": "bob.two"}, headers=ah)
    assert added.status_code == 200
    assert added.json()["id"] == bob["user"]["id"]

    # Duplicate contact prevented
    dup = client.post("/api/v1/contacts", json={"username": "bob.two"}, headers=ah)
    assert dup.status_code == 409

    # List and remove
    listed = client.get("/api/v1/contacts", headers=ah)
    assert len(listed.json()) == 1
    removed = client.delete(f"/api/v1/contacts/{bob['user']['id']}", headers=ah)
    assert removed.status_code == 200
    assert client.get("/api/v1/contacts", headers=ah).json() == []


def test_conversations_groups_and_permissions(client: TestClient) -> None:
    alice = _register(client, "alice.chat", "Alice Chat")
    bob = _register(client, "bob.chat", "Bob Chat")
    carol = _register(client, "carol.chat", "Carol Chat")
    dave = _register(client, "dave.chat", "Dave Chat")

    ah = _headers(alice["accessToken"])
    bh = _headers(bob["accessToken"])
    dh = _headers(dave["accessToken"])

    # Direct creation + reuse
    d1 = client.post("/api/v1/conversations/direct", json={"userId": bob["user"]["id"]}, headers=ah)
    assert d1.status_code == 200
    d2 = client.post("/api/v1/conversations/direct", json={"userId": alice["user"]["id"]}, headers=bh)
    assert d2.status_code == 200
    assert d1.json()["id"] == d2.json()["id"]
    assert len(d1.json()["participants"]) == 2

    # Non-member cannot access direct chat
    assert client.get(f"/api/v1/conversations/{d1.json()['id']}", headers=dh).status_code == 404

    # Group creation
    grp = client.post(
        "/api/v1/groups",
        json={"name": "Weekend Crew", "memberIds": [bob["user"]["id"]], "color": "mint"},
        headers=ah,
    )
    assert grp.status_code == 200
    gid = grp.json()["id"]
    assert grp.json()["members"][0]["role"] == "Admin"

    # Non-admin cannot rename group or add members
    assert client.patch(f"/api/v1/groups/{gid}", json={"name": "Hijacked"}, headers=bh).status_code == 403
    assert client.post(f"/api/v1/groups/{gid}/members", json={"userId": carol["user"]["id"]}, headers=bh).status_code == 403

    # Admin can add/remove members & rename
    added = client.post(f"/api/v1/groups/{gid}/members", json={"userId": carol["user"]["id"]}, headers=ah)
    assert added.status_code == 200
    assert len(added.json()["members"]) == 3

    renamed = client.patch(f"/api/v1/groups/{gid}", json={"name": "Hiking Crew"}, headers=ah)
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Hiking Crew"

    removed = client.delete(f"/api/v1/groups/{gid}/members/{carol['user']['id']}", headers=ah)
    assert removed.status_code == 200
    assert len(removed.json()["members"]) == 2

    # Mute and archive
    muted = client.post(f"/api/v1/conversations/{gid}/mute", headers=ah)
    assert muted.status_code == 200 and muted.json()["muted"] is True
    archived = client.post(f"/api/v1/conversations/{gid}/archive", headers=ah)
    assert archived.status_code == 200 and archived.json()["archived"] is True


def test_messages_receipts_reactions_uploads_and_expiry(client: TestClient) -> None:
    alice = _register(client, "alice.msg", "Alice Msg")
    bob = _register(client, "bob.msg", "Bob Msg")
    eve = _register(client, "eve.msg", "Eve Msg")
    ah = _headers(alice["accessToken"])
    bh = _headers(bob["accessToken"])
    eh = _headers(eve["accessToken"])

    conv = client.post("/api/v1/conversations/direct", json={"userId": bob["user"]["id"]}, headers=ah).json()
    cid = conv["id"]

    # Send message
    m1 = client.post(f"/api/v1/conversations/{cid}/messages", json={"content": "Hello Bob!"}, headers=ah)
    assert m1.status_code == 200
    msg1 = m1.json()
    assert msg1["status"] == "sent"

    # Reply to message
    m2 = client.post(
        f"/api/v1/conversations/{cid}/messages",
        json={"content": "Replying back", "replyTo": msg1["id"]},
        headers=bh,
    )
    assert m2.status_code == 200
    assert m2.json()["replyTo"] == msg1["id"]

    # Unrelated user cannot access messages
    assert client.get(f"/api/v1/conversations/{cid}/messages", headers=eh).status_code == 404
    assert client.get(f"/api/v1/messages/{msg1['id']}", headers=eh).status_code == 404

    # Bob fetches messages -> marks msg1 delivered
    bob_msgs = client.get(f"/api/v1/conversations/{cid}/messages", headers=bh).json()
    assert len(bob_msgs) == 2
    alice_m1 = client.get(f"/api/v1/messages/{msg1['id']}", headers=ah).json()
    assert alice_m1["status"] == "delivered"

    # Bob marks conversation read -> msg1 becomes read, and delivered cannot regress it
    assert client.post(f"/api/v1/conversations/{cid}/read", headers=bh).status_code == 200
    assert client.get(f"/api/v1/messages/{msg1['id']}", headers=ah).json()["status"] == "read"
    assert client.post(f"/api/v1/messages/{msg1['id']}/delivered", headers=bh).status_code == 200
    assert client.get(f"/api/v1/messages/{msg1['id']}", headers=ah).json()["status"] == "read"

    # Reactions toggle & delete
    r1 = client.post(f"/api/v1/messages/{msg1['id']}/reactions", json={"emoji": "❤️"}, headers=bh)
    assert r1.status_code == 200
    assert r1.json()["reactions"] == [{"emoji": "❤️", "userIds": [bob["user"]["id"]]}]
    r2 = client.delete(f"/api/v1/messages/{msg1['id']}/reactions?emoji=❤️", headers=bh)
    assert r2.status_code == 200
    assert r2.json()["reactions"] == []

    # Soft delete
    assert client.delete(f"/api/v1/messages/{msg1['id']}", headers=bh).status_code == 403
    assert client.delete(f"/api/v1/messages/{msg1['id']}", headers=ah).status_code == 200
    deleted = client.get(f"/api/v1/messages/{msg1['id']}", headers=bh).json()
    assert deleted["isDeleted"] is True
    assert deleted["content"] == "This message was deleted"

    # Upload authorization & validation
    bad_upload = client.post(
        "/api/v1/uploads",
        files={"file": ("malware.exe", b"mz", "application/x-msdownload")},
        headers=ah,
    )
    assert bad_upload.status_code == 400

    good_upload = client.post(
        f"/api/v1/uploads?conversation_id={cid}",
        files={"file": ("note.txt", b"hello cipher", "text/plain")},
        headers=ah,
    )
    assert good_upload.status_code == 200
    att = good_upload.json()
    assert client.get(att["url"], headers=bh).status_code == 200
    assert client.get(att["url"], headers=eh).status_code == 403

    # Disappearing message expiration
    exp_res = client.post(
        f"/api/v1/conversations/{cid}/messages",
        json={"content": "Vanishing soon", "expiresInSeconds": 60},
        headers=ah,
    )
    assert exp_res.status_code == 200
    assert exp_res.json()["expiresAt"] is not None
    assert exp_res.json()["content"] == "Vanishing soon"
    exp_id = exp_res.json()["id"]

    invalid_expiry = client.post(
        f"/api/v1/conversations/{cid}/messages",
        json={"content": "Too short", "expiresInSeconds": 29},
        headers=ah,
    )
    assert invalid_expiry.status_code == 422

    # Simulate expiry in test DB
    session_factory = client._testing_session_local  # type: ignore[attr-defined]
    with session_factory() as db:
        row = db.get(Message, exp_id)
        assert row is not None
        row.expires_at = utcnow() - timedelta(seconds=5)
        db.commit()

    assert client.get(f"/api/v1/messages/{exp_id}", headers=ah).status_code == 404
    visible_ids = [m["id"] for m in client.get(f"/api/v1/conversations/{cid}/messages", headers=ah).json()]
    assert exp_id not in visible_ids


def test_websockets_realtime_typing_presence_and_auth(client: TestClient) -> None:
    alice = _register(client, "alice.ws", "Alice WS")
    bob = _register(client, "bob.ws", "Bob WS")
    ah = _headers(alice["accessToken"])

    conv = client.post("/api/v1/conversations/direct", json={"userId": bob["user"]["id"]}, headers=ah).json()
    cid = conv["id"]

    # Reject unauthenticated WS connection
    try:
        with client.websocket_connect("/ws"):
            raise AssertionError("Unauthenticated WS should not stay open")
    except WebSocketDisconnect as exc:
        assert exc.code == 4401

    with client.websocket_connect(f"/ws?token={alice['accessToken']}") as ws_alice:
        with client.websocket_connect(f"/ws?token={bob['accessToken']}") as ws_bob:
            # Alice receives presence.online for Bob
            presence_evt = ws_alice.receive_json()
            assert presence_evt["type"] == "presence.online"
            assert presence_evt["data"]["id"] == bob["user"]["id"]

            # Typing start
            ws_alice.send_json({"type": "typing.start", "conversation_id": cid})
            typing_evt = ws_bob.receive_json()
            assert typing_evt["type"] == "typing.start"
            assert typing_evt["conversation_id"] == cid

            # Sending via REST broadcasts message.new + conversation.updated over WS
            sent = client.post(
                f"/api/v1/conversations/{cid}/messages",
                json={"content": "Real-time hello!"},
                headers=ah,
            )
            assert sent.status_code == 200

            bob_msg_evt = ws_bob.receive_json()
            assert bob_msg_evt["type"] == "message.new"
            assert bob_msg_evt["data"]["content"] == "Real-time hello!"

            bob_conv_evt = ws_bob.receive_json()
            assert bob_conv_evt["type"] == "conversation.updated"
            assert bob_conv_evt["data"]["unreadCount"] == 1

            # Bob marks conversation read over WS -> Alice gets message.status read
            ws_bob.send_json({"type": "conversation.read", "conversation_id": cid})
            alice_msg_evt = ws_alice.receive_json()
            assert alice_msg_evt["type"] == "message.new"
            alice_conv_evt = ws_alice.receive_json()
            assert alice_conv_evt["type"] == "conversation.updated"
            alice_status_evt = ws_alice.receive_json()
            assert alice_status_evt["type"] == "message.status"
            assert alice_status_evt["data"]["status"] == "read"

        # After Bob disconnects, Alice receives presence.offline
        offline_evt = ws_alice.receive_json()
        assert offline_evt["type"] == "presence.offline"
        assert offline_evt["data"]["id"] == bob["user"]["id"]


def test_message_pagination_persistence_and_contact_removal(client: TestClient) -> None:
    alice = _register(client, "alice.pers", "Alice Pers")
    bob = _register(client, "bob.pers", "Bob Pers")
    ah = _headers(alice["accessToken"])
    bh = _headers(bob["accessToken"])

    client.post("/api/v1/contacts", json={"username": "bob.pers"}, headers=ah)
    conv = client.post("/api/v1/conversations/direct", json={"userId": bob["user"]["id"]}, headers=ah).json()
    cid = conv["id"]

    sent_msgs = []
    for idx in range(5):
        res = client.post(
            f"/api/v1/conversations/{cid}/messages",
            json={"content": f"Message {idx}"},
            headers=ah,
        )
        assert res.status_code == 200
        sent_msgs.append(res.json())

    # Pagination with limit and before
    page1 = client.get(f"/api/v1/conversations/{cid}/messages?limit=2", headers=bh).json()
    assert [m["content"] for m in page1] == ["Message 3", "Message 4"]
    page0 = client.get(
        f"/api/v1/conversations/{cid}/messages?limit=2&before={page1[0]['createdAt']}",
        headers=bh,
    ).json()
    assert [m["content"] for m in page0] == ["Message 1", "Message 2"]

    # Removing contact preserves historical messages
    assert client.delete(f"/api/v1/contacts/{bob['user']['id']}", headers=ah).status_code == 200
    still_there = client.get(f"/api/v1/conversations/{cid}/messages", headers=ah).json()
    assert len(still_there) == 5

