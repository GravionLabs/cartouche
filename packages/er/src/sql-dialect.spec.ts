import { describe, expect, it } from 'vitest';
import { sqlDialect } from './sql-dialect';
import pgDump from './testing/shop-dump.sql?raw';
import mysqlDump from './testing/shop-mysql.sql?raw';

describe('sqlDialect', () => {
  it.each([
    ['ENGINE=', 'CREATE TABLE `a` (x int) ENGINE = InnoDB;'],
    ['AUTO_INCREMENT', 'CREATE TABLE `a` (x int auto_increment);'],
    ['a KEY line', 'CREATE TABLE `a` (x int,\n  KEY `i` (x));'],
    ['a UNIQUE KEY line without a name', 'CREATE TABLE `a` (x int, UNIQUE KEY (x));'],
    ['a KEY line with a plain name', 'CREATE TABLE `a` (x int, KEY i (`x`));'],
    ['a */ in a string of a /*! block', "/*!50003 SELECT '*/' */; CREATE TABLE `a` (x int);"],
    ['a /*! comment', '/*!40101 SET NAMES utf8 */; CREATE TABLE `a` (x int);'],
    ["a \\' before the sign", "CREATE TABLE `a` (x int COMMENT 'it\\'s') ENGINE=InnoDB;"],
    ['a quote in a # comment', "# it's\nCREATE TABLE `a` (x int) ENGINE=InnoDB;"],
    ['a dump of mysqldump', mysqlDump],
  ])('takes a name in backticks with %s for MySQL', (_, text) => {
    expect(sqlDialect(text)).toBe('mysql');
  });

  it.each([
    ['backticks alone', 'CREATE TABLE `a` (`x` int PRIMARY KEY AUTOINCREMENT);'],
    ['columns named key', 'CREATE TABLE `a` (x int, key text, key varchar(10));'],
    ['a sign without backticks', 'CREATE TABLE a (x int AUTO_INCREMENT) ENGINE=InnoDB;'],
    ['signs in a string', "CREATE TABLE `a` (x text DEFAULT 'ENGINE= /*! , KEY (');"],
    ['signs in comments', '-- ENGINE=\n/* AUTO_INCREMENT */ CREATE TABLE `a` (x int);'],
    ['a backtick in a string', "CREATE TABLE a (x text DEFAULT '`') ENGINE=x;"],
    [
      'strings that end in a backslash',
      "CREATE TABLE `a` (x text DEFAULT 'C:\\', y text DEFAULT ' ENGINE=');",
    ],
    ['rows of COPY', 'CREATE TABLE a (x text);\nCOPY a FROM stdin;\n`x` ENGINE=\n\\.\n'],
    ['a dump of pg_dump', pgDump],
  ])('takes %s for no sign', (_, text) => {
    expect(sqlDialect(text)).toBe('other');
  });
});
