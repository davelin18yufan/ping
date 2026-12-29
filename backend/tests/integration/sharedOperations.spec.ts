/**
 * Shared GraphQL operations Tests (TC-S-M-06)
 *
 * Web and mobile send these operations as plain strings, so nothing else checks
 * their field names. Validate each one against the real schema.
 */

import { describe, expect, test } from "bun:test"
import { parse, validate } from "graphql"

import { schema } from "@/graphql/schema"

import * as operations from "../../../shared/chat/operations"

describe("Shared chat operations", () => {
    test.each(Object.entries(operations))("%s matches the schema", (_name, source) => {
        const errors = validate(schema, parse(source))
        expect(errors.map((error) => error.message)).toEqual([])
    })
})
