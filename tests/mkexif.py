import sys, datetime, zoneinfo
from PIL import Image
now=datetime.datetime.now(zoneinfo.ZoneInfo('Asia/Jakarta')); src=Image.open(sys.argv[1]).convert('RGB')
for name,dt in [('foto_lama',now-datetime.timedelta(days=2)),('foto_baru',now)]:
    ex=Image.Exif(); s=dt.strftime('%Y:%m:%d %H:%M:%S'); ex[0x0132]=s; ex.get_ifd(0x8769)[0x9003]=s
    src.save(f'{sys.argv[2]}/{name}.jpg', exif=ex.tobytes(), quality=85)
