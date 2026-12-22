import unittest


def normalize_tag(value):
    """去掉首尾空格并转为小写。"""
    return value.strip().lower()


class NormalizeTagTests(unittest.TestCase):
    def test_strips_whitespace(self):
        self.assertEqual(normalize_tag("  tag  "), "tag")

    def test_lowercases(self):
        self.assertEqual(normalize_tag(" Hello World "), "hello world")


if __name__ == "__main__":
    unittest.main()
