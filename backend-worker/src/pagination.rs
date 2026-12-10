/// Use the first page or the smallest page size for nonpositive inputs.
pub fn positive_or_one(value: i64) -> i64 {
    if value < 1 {
        1
    } else {
        value
    }
}
