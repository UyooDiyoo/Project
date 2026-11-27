let numbers = [5, 3, 8, 1, 4];

for (let i = 0; i < numbers.length; i++) {
    let minIndex = i;
    for (let j = i + 1; j < numbers.length; j++) {
        if (numbers[j] < numbers[minIndex]) {
            minIndex = j;
        }
    }
    // Swap the found minimum element with the first element
    let temp = numbers[i];
    numbers[i] = numbers[minIndex];
    numbers[minIndex] = temp;
}
console.log(numbers);