let student = {id: "1", Title: "Math Today", available: "True"};

let text = JSON.stringify(student);

let again = JSON.parse(text);

console.log(again);
