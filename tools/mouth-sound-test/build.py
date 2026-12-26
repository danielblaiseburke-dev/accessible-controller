import pathlib,sys
h=pathlib.Path(__file__).parent; t=(h/'template.html').read_text(encoding='utf-8')
t=t.replace('/*SOUNDS*/',(h/'sounds.js').read_text(encoding='utf-8')).replace('/*WORDS*/',(h/'words.json').read_text().strip())
pathlib.Path(sys.argv[1]).write_text(t,encoding='utf-8')
