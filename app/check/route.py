"""Positions, one per second: lat lon height. Down below the Hahnenkammbahn, a rest of four minutes (GPS trembles a little, then nothing changes at all), further down, again and again"""
A, B = (47.42684, 12.37279, 1660), (47.44397, 12.39187, 765)
for lap in range(4):
    for i in range(520): f = (min(i, 130) + max(0, i - 390)) / 300; print(*('%.6f' % (a + (b - a) * f + (i % 3 - 1) * 1e-5 * (i < 260)) for a, b in zip(A, B)))
