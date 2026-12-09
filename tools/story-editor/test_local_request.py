"""The story editor answers only requests for its own address (DNS rebinding, pages of other sites or ports).
Run: python -I -m unittest test_local_request   (from tools/story-editor)"""
import os
import sys
import types
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import story_editor as se  # noqa: E402


def request(host, origin=None, port=4310):
    headers = {"Host": host}
    if origin is not None:
        headers["Origin"] = origin
    fake = types.SimpleNamespace(server=types.SimpleNamespace(server_address=("127.0.0.1", port)), headers=headers)
    return se.Handler.local_request(fake)


class LocalRequest(unittest.TestCase):
    def test_own_address(self):
        self.assertTrue(request("127.0.0.1:4310"))
        self.assertTrue(request("localhost:4310", "http://localhost:4310"))

    def test_rebound_name_refused(self):
        self.assertFalse(request("evil.example:4310"))
        self.assertFalse(request(""))

    def test_other_origin_refused(self):
        self.assertFalse(request("127.0.0.1:4310", "http://evil.example"))
        self.assertFalse(request("127.0.0.1:4310", "http://127.0.0.1:8080"))   # another local server
        self.assertFalse(request("127.0.0.1:4310", "null"))


if __name__ == "__main__":
    unittest.main()
