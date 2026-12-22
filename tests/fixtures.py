from openpyxl import Workbook,load_workbook
from openpyxl.styles import Font,PatternFill,Border,Side
from pathlib import Path
from datetime import date
from copy import copy
p=Path(__file__).resolve().parents[1]/'fixtures';p.mkdir(exist_ok=True)
w=Workbook();s=w.active;s.title="Budget";s.append(['Category','Annual budget','Actual','Remaining'])
s.append(['Dining',1000,275,'=B2-C2']);s.append(['Groceries',1200,200,'=B3-C3']);s.append(['Total','=SUM(B2:B3)','=SUM(C2:C3)','=SUM(D2:D3)'])
s.row_dimensions[1].height=25;s.column_dimensions['A'].width=24;s.column_dimensions['B'].width=17
for c in s[1]:c.font=Font(bold=True,color='FFFFFF');c.fill=PatternFill('solid',fgColor='253F59')
for row in s.iter_rows(min_row=2,min_col=2,max_col=4):
 for c in row:c.number_format='"$"#,##0.00;[Red]("$"#,##0.00)'
s=w.create_sheet('2026 Finance');s.append(['Date','Account','Category','Amount','Reference'])
for r in [(date(2026,1,2),'Checking','Personal - Credit Card',500,'00001'),(date(2026,1,3),'Card','Dining',300,'00002'),(date(2026,1,4),'Card','Groceries',200,'00003'),(date(2026,1,5),'Card','Dining',-25.5,'00004'),(date(2026,1,6),'Card','Groceries',0,'00005')]:s.append(r)
s['C8']='Total';s['D8']='=SUM(D2:D6)';s.column_dimensions['A'].width=15;s.column_dimensions['C'].width=26
for cell in s['D'][1:8]:cell.number_format='"$"#,##0.00;[Red]("$"#,##0.00)'
s['E2'].number_format='@'
w.save(p/'Sample.xlsx')
w=Workbook();s=w.active;s.title='Sheet 1';w.save(p/'Blank.xlsx')
# Generated stress file not shipped; tests generate it when Python + openpyxl are available.
w=Workbook();w.remove(w.active)
for i in range(10):
 s=w.create_sheet(f'Account {i+1}');s.append(['ID','Amount']+[f'Field {j}' for j in range(3,21)])
 for r in range(1500):
  s.append([i*1500+r+1,1]+['synthetic']+([f'=B{r+2}*2'] if r<100 else [None])+[None]*15+[r])
w.save(p/'Stress.xlsx')
