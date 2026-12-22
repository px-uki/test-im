import unittest


def trim_name(value):
    """去除名字首尾空格。"""
    return value.strip()


class TrimNameTest(unittest.TestCase):
    def test_strips_surrounding_spaces(self):
        self.assertEqual(trim_name("  Alice  "), "Alice")

    def test_keeps_inner_spaces(self):
        self.assertEqual(trim_name(" Mary Jane "), "Mary Jane")


if __name__ == "__main__":
    unittest.main()
