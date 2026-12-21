#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""세이린뷰티 RSS(rss.xml) WebSub(PubSubHubbub) publish 알림 스크립트.

- https://pubsubhubbub.appspot.com/ 허브에 hub.mode=publish&hub.url=... 를 POST로 보낸다.
- 허브가 2xx(보통 204 No Content)를 돌려주면 성공으로 보고 종료코드 0을 반환한다.
사용법: python3 scripts/websub_ping.py
"""
import sys
import urllib.error
import urllib.parse
import urllib.request

HUB_URL = "https://pubsubhubbub.appspot.com/"
FEED_URL = "https://seilinbeauty.com/rss.xml"
TIMEOUT = 20


def main():
    data = urllib.parse.urlencode({
        "hub.mode": "publish",
        "hub.url": FEED_URL,
    }).encode("utf-8")
    req = urllib.request.Request(
        HUB_URL,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "seilinbeauty-websub-ping/1.0",
        },
    )
    print(f"POST {HUB_URL} hub.mode=publish hub.url={FEED_URL}")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            status = resp.status
            body = resp.read().decode("utf-8", errors="replace").strip()
    except urllib.error.HTTPError as e:
        status = e.code
        body = e.read().decode("utf-8", errors="replace").strip()
    except Exception as e:
        print(f"ERROR: {type(e).__name__}: {e}")
        return 1

    print(f"HTTP {status}")
    if body:
        print(body[:500])
    if 200 <= status < 300:
        print("OK: WebSub publish 알림을 허브가 수신했습니다.")
        return 0
    print("FAIL: 허브가 2xx가 아닌 응답을 돌려줬습니다.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
