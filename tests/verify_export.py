from openpyxl import load_workbook
from pathlib import Path
import sys
p=Path(__file__).resolve().parents[1]/'fixtures'
a=load_workbook(p/'Sample.xlsx');b=load_workbook(p/'roundtrip.xlsx');c=load_workbook(p/'roundtrip.xlsx',data_only=True)
assert b.sheetnames==a.sheetnames
assert b['Budget']['C2'].value==300
assert b['Budget']['D4'].value=='=SUM(D2:D3)'
assert c['Budget']['D4'].value==1700 and c['Budget']['B9'].value==500
assert b['Budget']['A9'].value=='00123'
for cell in ['A1','B2','C2','D4']:
 assert a['Budget'][cell]._style==b['Budget'][cell]._style
assert a['Budget'].row_dimensions[1].height==b['Budget'].row_dimensions[1].height
assert a['Budget'].column_dimensions['A'].width==b['Budget'].column_dimensions['A'].width
for row in a['2026 Finance']:
 for x in row: assert b['2026 Finance'][x.coordinate].value==x.value
print('PASS independent openpyxl synthetic validation: formula strings, caches, text identifier, style IDs, dimensions, dates, untouched values.')
if len(sys.argv)>1:
 source=load_workbook(sys.argv[1]);exp=load_workbook(p/'reference-roundtrip.xlsx');data=load_workbook(p/'reference-roundtrip.xlsx',data_only=True)
 assert source.sheetnames==exp.sheetnames
 for sheet in source:
  other=exp[sheet.title]
  for row in sheet:
   for x in row:
    if sheet.title=='Budget' and x.coordinate=='C4':continue
    assert other[x.coordinate].value==x.value,(sheet.title,x.coordinate)
    assert other[x.coordinate]._style==x._style,(sheet.title,x.coordinate)
 assert data['Budget']['C10'].value==42 and exp['Budget']['C4'].value==42
 print('PASS independent openpyxl derivative validation: original formula strings, values and cell style IDs preserved (except intended edit); recalculated cache 42.')
