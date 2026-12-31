import Foundation
@testable import Memo
import Testing

/// Counts read as a person would say them; the forms live in the string catalog.
struct WordsTests {
    private func said(_ words: LocalizedStringResource) -> String { String(localized: words) }

    @Test func countsReadNaturally() {
        #expect(said("\(1) files") == "1 file")
        #expect(said("\(3) files") == "3 files")
        #expect(said("\(0) remarks") == "No remarks yet")
        #expect(said("\(1) remarks") == "1 remark")
        #expect(said("Overdue \(1) days") == "Overdue 1 day")
        #expect(said("With \("Shirin Akter") for \(1) days") == "With Shirin Akter for 1 day")
        #expect(said("With \("Shirin Akter") for \(2) days") == "With Shirin Akter for 2 days")
        #expect(said("\(1) pages · version \(2)") == "1 page · version 2")
        #expect(said("\("CR/1") · document and \(1) files") == "CR/1 · document and 1 file")
        #expect(said("\(1) memos, \("2 MB") · kept \(7) days") == "1 memo, 2 MB · kept 7 days")
    }
}
