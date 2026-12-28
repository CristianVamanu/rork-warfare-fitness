import re;s=open('../rf/pick.py').read()
s=re.sub(r'^L=\[.*\]$','import lines,sys;R=sys.argv[1];L=getattr(lines,R)',s,flags=re.M).replace("glob.glob('tk/*.wav')","glob.glob(f'tk/{R}*.wav')").replace("f[3:5]","f[4:6]").replace("open('best.json','w')","open(f'best{R}.json','w')").replace("replace('16','sixteen')","replace('16','sixteen').replace('1st','first').replace('2nd','second').replace('3rd','third')")
exec(s)
