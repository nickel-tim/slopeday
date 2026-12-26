"""Positions of a ride up the Hahnenkammbahn and back down, one per second: lat lon height"""
import sys
A, B = (47.44397, 12.39187, 765), (47.42684, 12.37279, 1660)
up = int(sys.argv[1]) if len(sys.argv) > 1 else 400
for i in range(2 * up):
    f = i / up if i < up else 2 - i / up
    print(*('%.6f' % (a + (b - a) * f) for a, b in zip(A, B)))
