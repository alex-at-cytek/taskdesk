const ID = '1jRT-uMunewGtn1WALSQNcMx_Al478SmPeJyKMA7_zKw';
function doGet(){return HtmlService.createHtmlOutputFromFile('Index').setTitle('TaskDesk M0');}
function listTasks(){return SpreadsheetApp.openById(ID).getSheetByName('Tasks').getDataRange().getDisplayValues().slice(1);}
function createTask(title){
 if(typeof title!=='string'||!title.trim()||title.length>200||/^[=+\-@]/.test(title.trim())) throw new Error('Invalid title');
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try {const id=Utilities.getUuid();SpreadsheetApp.openById(ID).getSheetByName('Tasks').appendRow([id,title.trim(),'UNASSIGNED','UNASSIGNED','INBOX','',1]);SpreadsheetApp.flush();return id;} finally {lock.releaseLock();}
}
