#include <stdio.h>
#include <sys/stat.h>

// APFS exchanges both directories in one operation, even during rollback.
// This tool runs as the current user, without privilege elevation.
int main(int argc, char **argv) {
    struct stat current, candidate;
    if (argc != 3 ||
        lstat(argv[1], &current) || !S_ISDIR(current.st_mode) ||
        lstat(argv[2], &candidate) || !S_ISDIR(candidate.st_mode) ||
        current.st_dev != candidate.st_dev || current.st_ino == candidate.st_ino)
        return 1;
    return renamex_np(argv[1], argv[2], RENAME_SWAP) == 0 ? 0 : 2;
}
