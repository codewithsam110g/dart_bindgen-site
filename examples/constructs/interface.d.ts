interface Person {
  name: string;
  email?: string;
}

declare function findPerson(id: string): Person;
declare function createPerson(person: Person): void;
